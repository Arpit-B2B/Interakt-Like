import { query, queryOne, execute, parseJson } from './db';
import {
  sendMetaWhatsAppMessage,
  resolveTemplateMediaHeaderParam,
} from './whatsapp';
import { notifyCampaignDispatchedPush } from './push';
import {
  buildTemplateButtonSendComponents,
  extractHeaderTextVariables,
  mergeMissingTemplateComponents,
  resolveRecipientTemplateValue,
  type MetaTemplateSendComponent,
} from '@/lib/templateParams';
import type { WhatsAppTemplateButton, WhatsAppTemplateHeader } from '@/lib/types';
import { resolveCaughtWhatsAppError, resolveWhatsAppError } from '@/lib/whatsappErrors';
import {
  AuthenticatedUser,
  getContactVisibilityCondition,
  resolveUserRoleAndPermissions,
  userCanSendCampaigns,
} from './auth';

export interface CampaignRecipientRow {
  id: number;
  name: string;
  phone: string;
  company?: string | null;
  email?: string | null;
  opt_in_status?: string;
}

export async function resolveCampaignAudience(
  tenantId: number,
  targetType: string,
  targetIds: number[],
  options: {
    includeOptedOut?: boolean;
    user?: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role' | 'team'>;
  } = {}
): Promise<CampaignRecipientRow[]> {
  const cleanType = ['all', 'groups', 'tags', 'contacts'].includes(targetType)
    ? targetType
    : 'all';
  const ids = Array.isArray(targetIds) ? targetIds.map(Number).filter(Boolean) : [];

  if (cleanType !== 'all' && ids.length === 0) {
    return [];
  }

  let sql =
    "SELECT DISTINCT c.id, c.name, c.phone, c.company, c.email, COALESCE(c.opt_in_status, 'opted_in') as opt_in_status FROM contacts c WHERE c.tenant_id = ?";
  const params: any[] = [tenantId];

  if (options.user) {
    const vis = await getContactVisibilityCondition(options.user, 'c');
    if (vis.sql !== '1=1') {
      sql += ` AND ${vis.sql}`;
      params.push(...vis.params);
    }
  }

  if (!options.includeOptedOut) {
    sql += " AND COALESCE(c.opt_in_status, 'opted_in') != 'opted_out'";
  }

  if (cleanType === 'groups') {
    sql += ` AND EXISTS (SELECT 1 FROM contact_group_members cgm WHERE cgm.contact_id = c.id AND cgm.group_id IN (${ids.map(() => '?').join(',')}))`;
    params.push(...ids);
  } else if (cleanType === 'tags') {
    sql += ` AND EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id IN (${ids.map(() => '?').join(',')}))`;
    params.push(...ids);
  } else if (cleanType === 'contacts') {
    sql += ` AND c.id IN (${ids.map(() => '?').join(',')})`;
    params.push(...ids);
  }

  sql += ' ORDER BY c.name ASC';

  return query<CampaignRecipientRow>(sql, params);
}

export async function executeCampaignDispatch(
  campaignId: number,
  user: { id?: number | null; tenant_id: number },
  template: any,
  templateParams: Record<string, any>,
  recipients: Array<{ id: number; name: string; phone: string }>
) {
  let sentCount = 0;
  let deliveredCount = 0;
  let readCount = 0;
  let failedCount = 0;

  const utcNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
  const startStr = utcNow();

  // Mark campaign started_at if not already set
  await execute(
    "UPDATE campaigns SET status = 'processing', started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?",
    [startStr, startStr, campaignId]
  );

  const headerData =
    typeof template.header === 'string'
      ? parseJson<WhatsAppTemplateHeader | null>(template.header, null)
      : (template.header as WhatsAppTemplateHeader | null);
  const buttonsData =
    typeof template.buttons === 'string'
      ? parseJson<WhatsAppTemplateButton[] | null>(template.buttons, null)
      : (template.buttons as WhatsAppTemplateButton[] | null);
  const mediaHeader = templateParams?.__media_header || null;

  // Separate real body template variables (numeric/named keys) from internal config (__*)
  const varEntries = Object.entries(templateParams || {}).filter(([k]) => !k.startsWith('__'));
  const headerTextVars = extractHeaderTextVariables(headerData);

  // Resolve media header once for the whole campaign batch
  let resolvedHeaderParam: any = null;
  let attachmentDisplayMeta: {
    attachment_url: string;
    file_name: string;
    file_size?: number;
    mime_type?: string;
    is_local_file?: boolean;
  } | null = null;

  if (headerData?.type && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerData.type)) {
    const resolved = await resolveTemplateMediaHeaderParam({
      tenantId: user.tenant_id,
      headerType: headerData.type,
      mediaHeader,
      exampleHandle: headerData.example?.header_handle?.[0] || null,
    });
    resolvedHeaderParam = resolved.headerParam;
    attachmentDisplayMeta = resolved.attachmentMeta;
  }

  for (const recipient of recipients) {
    try {
      // 1. Personalize message template text for local database record
      let renderedText = template.body || '';

      // Replace variable mappings: {{1}}, {{2}}, etc.
      for (const [varNum, rawVal] of varEntries) {
        let val = String(rawVal ?? '');
        if (val === '{{contact.name}}' || val === 'Name' || !val) {
          val = recipient.name || 'Valued Customer';
        } else if (val === '{{contact.phone}}' || val === 'Phone') {
          val = recipient.phone || '';
        }
        renderedText = renderedText.replace(new RegExp(`\\{\\{${varNum}\\}\\}`, 'g'), val);
      }
      renderedText = renderedText.replace(/\{\{1\}\}/g, recipient.name || 'Valued Customer');

      // 2. Build Meta template components payload
      let components: MetaTemplateSendComponent[] = [];

      // Header parameters (if media header resolved or dynamic TEXT header variable)
      if (resolvedHeaderParam) {
        components.push({
          type: 'header',
          parameters: [resolvedHeaderParam],
        });
      } else if (headerTextVars.length > 0) {
        components.push({
          type: 'header',
          parameters: headerTextVars.map((hk) => ({
            type: 'text',
            text: resolveRecipientTemplateValue(
              templateParams?.[`__header_${hk}`] ??
                headerData?.sample_value ??
                headerData?.example?.header_text?.[0],
              recipient
            ),
          })),
        });
      }

      // Body parameters
      const bodyParams: Array<Record<string, unknown>> = [];
      const varKeys = varEntries.map(([k]) => k).sort((a, b) => Number(a) - Number(b));
      if (varKeys.length > 0) {
        for (const k of varKeys) {
          bodyParams.push({
            type: 'text',
            text: resolveRecipientTemplateValue(templateParams[k], recipient),
          });
        }
      } else if (renderedText !== (template.body || '')) {
        // Fallback for {{1}} if template had variables but no explicit mappings
        bodyParams.push({ type: 'text', text: recipient.name || 'Valued Customer' });
      }

      if (bodyParams.length > 0) {
        components.push({
          type: 'body',
          parameters: bodyParams,
        });
      }

      // Dynamic URL / Copy Code button parameters
      if (Array.isArray(buttonsData) && buttonsData.length > 0) {
        const buttonValueMap: Record<string, string> = {};
        for (const [k, rawVal] of Object.entries(templateParams || {})) {
          if (k.startsWith('__btn_')) {
            const idxKey = k.slice('__btn_'.length);
            buttonValueMap[idxKey] = resolveRecipientTemplateValue(rawVal, recipient, '');
          }
        }
        const btnComps = buildTemplateButtonSendComponents(buttonsData, buttonValueMap);
        components.push(...btnComps);
        components = mergeMissingTemplateComponents({
          existingComponents: components,
          templateHeader: headerData,
          templateButtons: buttonsData,
          fallbackHeaderTextValue: recipient.name || 'Valued Customer',
        });
      }

      // 3. Find or create conversation for this contact
      let conv = await queryOne<any>(
        'SELECT id FROM conversations WHERE tenant_id = ? AND contact_id = ? LIMIT 1',
        [user.tenant_id, recipient.id]
      );

      const dispatchNow = utcNow();

      if (!conv) {
        const convRes = await execute(
          `INSERT INTO conversations (tenant_id, contact_id, status, last_message_at, unread_count, created_at, updated_at)
           VALUES (?, ?, 'open', ?, 0, ?, ?)`,
          [user.tenant_id, recipient.id, dispatchNow, dispatchNow, dispatchNow]
        );
        conv = { id: convRes.insertId };
      }

      // 4. Send message via Meta WhatsApp Cloud API
      const metaResult = await sendMetaWhatsAppMessage({
        tenantId: user.tenant_id,
        toPhone: recipient.phone,
        messageType: 'template',
        templateName: template.name,
        templateLanguage: template.language || 'en_US',
        components: components.length > 0 ? components : undefined,
      });

      if (metaResult.success && metaResult.metaMessageId) {
        const metaMsgId = metaResult.metaMessageId;
        const msgNow = utcNow();

        const messageMeta = {
          campaign_id: campaignId,
          template_name: template.name,
          template_language: template.language || 'en_US',
          ...(attachmentDisplayMeta
            ? {
                attachment_url: attachmentDisplayMeta.attachment_url,
                file_name: attachmentDisplayMeta.file_name,
                file_size: attachmentDisplayMeta.file_size,
                mime_type: attachmentDisplayMeta.mime_type,
              }
            : {}),
        };

        // Record outbound message in messages table
        const msgRes = await execute(
          `INSERT INTO messages 
           (tenant_id, conversation_id, sender_id, direction, message_type, message, status, meta_message_id, metadata, created_at, updated_at)
           VALUES (?, ?, ?, 'outbound', 'template', ?, 'sent', ?, ?, ?, ?)`,
          [
            user.tenant_id,
            conv.id,
            user.id ?? null,
            renderedText,
            metaMsgId,
            JSON.stringify(messageMeta),
            msgNow,
            msgNow,
          ]
        );

        if (attachmentDisplayMeta && attachmentDisplayMeta.is_local_file) {
          await execute(
            `INSERT INTO message_attachments (tenant_id, message_id, file_name, file_path, file_type, file_size, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              user.tenant_id,
              msgRes.insertId,
              attachmentDisplayMeta.file_name,
              attachmentDisplayMeta.attachment_url,
              attachmentDisplayMeta.mime_type || 'application/octet-stream',
              Number(attachmentDisplayMeta.file_size || 0),
              msgNow,
              msgNow,
            ]
          );
        }

        await execute(
          'UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?',
          [msgNow, msgNow, conv.id]
        );

        // Insert campaign recipient log
        await execute(
          `INSERT INTO campaign_recipients 
           (tenant_id, campaign_id, contact_id, phone, status, message_id, meta_message_id, rendered_message, sent_at, created_at)
           VALUES (?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?)`,
          [user.tenant_id, campaignId, recipient.id, recipient.phone, msgRes.insertId, metaMsgId, renderedText, msgNow, msgNow]
        );

        sentCount++;
      } else {
        // Meta API returned an error
        const resolvedErr =
          metaResult.errorInfo ||
          resolveWhatsAppError({
            code: metaResult.errorCode,
            subcode: metaResult.errorSubcode,
            message: metaResult.error || 'Meta Cloud API rejected message dispatch',
          });
        const errMsg = resolvedErr.formattedMessage;
        const failNow = utcNow();
        failedCount++;

        await execute(
          `INSERT INTO campaign_recipients 
           (tenant_id, campaign_id, contact_id, phone, status, error_message, created_at)
           VALUES (?, ?, ?, ?, 'failed', ?, ?)`,
          [user.tenant_id, campaignId, recipient.id, recipient.phone, errMsg, failNow]
        );
      }
    } catch (err: unknown) {
      console.error(`Failed to send campaign message to ${recipient.phone}:`, err);
      const errNow = utcNow();
      const caught = resolveCaughtWhatsAppError(err, 'Dispatch failure');
      failedCount++;
      await execute(
        `INSERT INTO campaign_recipients 
         (tenant_id, campaign_id, contact_id, phone, status, error_message, created_at)
         VALUES (?, ?, ?, ?, 'failed', ?, ?)`,
        [user.tenant_id, campaignId, recipient.id, recipient.phone, caught.resolved.formattedMessage, errNow]
      );
    }
  }

  const endStr = utcNow();

  // 5. Finalize campaign status and counters
  await execute(
    `UPDATE campaigns
     SET status = 'completed',
         completed_at = ?,
         total_recipients = ?,
         sent_count = ?,
         delivered_count = ?,
         read_count = ?,
         failed_count = ?,
         updated_at = ?
     WHERE id = ?`,
    [endStr, recipients.length, sentCount, deliveredCount, readCount, failedCount, endStr, campaignId]
  );

  try {
    await notifyCampaignDispatchedPush({
      tenantId: user.tenant_id,
      campaignId,
      sentCount,
      failedCount,
      triggeredByUserId: user.id ?? null,
    });
  } catch (pushErr) {
    console.warn('Campaign Web Push summary warning:', pushErr);
  }
}

/**
 * Find and dispatch all due scheduled campaigns atomically so multiple workers never double-send.
 */
export async function processDueScheduledCampaigns(): Promise<{
  processed_count: number;
  claimed_ids: number[];
  errors: string[];
}> {
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const claimedIds: number[] = [];
  const errors: string[] = [];

  const dueCampaigns = await query<any>(
    `SELECT * FROM campaigns
     WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?
     ORDER BY scheduled_at ASC
     LIMIT 10`,
    [nowStr]
  );

  for (const camp of dueCampaigns) {
    try {
      const claimRes = await execute(
        `UPDATE campaigns
         SET status = 'processing',
             started_at = COALESCE(started_at, ?),
             updated_at = ?
         WHERE id = ? AND status = 'scheduled' AND scheduled_at <= ?`,
        [nowStr, nowStr, camp.id, nowStr]
      );

      if (claimRes.affectedRows === 0) {
        continue; // already claimed or updated elsewhere
      }

      claimedIds.push(camp.id);

      const template = await queryOne<any>(
        'SELECT * FROM templates WHERE id = ? AND tenant_id = ? LIMIT 1',
        [camp.template_id, camp.tenant_id]
      );

      if (!template) {
        await execute(
          "UPDATE campaigns SET status = 'cancelled', updated_at = ? WHERE id = ?",
          [new Date().toISOString().slice(0, 19).replace('T', ' '), camp.id]
        );
        errors.push(`Campaign #${camp.id} cancelled: template #${camp.template_id} not found.`);
        continue;
      }

      let creatorScopeUser: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role' | 'team'> | undefined;
      if (camp.created_by) {
        const cRow = await queryOne<any>(
          `SELECT u.id, u.role_id, COALESCE(r.name, u.role) as role, COALESCE(u.can_send_campaigns, 1) as can_send_campaigns, tm.id as tm_id, tm.name as tm_name
           FROM users u
           LEFT JOIN user_roles ur ON u.id = ur.user_id
           LEFT JOIN roles r ON ur.role_id = r.id
           LEFT JOIN teams tm ON u.team_id = tm.id
           WHERE u.id = ? LIMIT 1`,
          [camp.created_by]
        );
        if (cRow) {
          const { roleName, permissions } = await resolveUserRoleAndPermissions(cRow, camp.tenant_id);
          const creatorHasCampaignAccess = userCanSendCampaigns({
            role: roleName,
            can_send_campaigns: Number(cRow.can_send_campaigns ?? 1) !== 0,
            permissions,
          });
          if (!creatorHasCampaignAccess) {
            await execute(
              "UPDATE campaigns SET status = 'cancelled', updated_at = ? WHERE id = ?",
              [new Date().toISOString().slice(0, 19).replace('T', ' '), camp.id]
            );
            errors.push(`Campaign #${camp.id} cancelled: creator campaign access disabled.`);
            continue;
          }
          creatorScopeUser = {
            id: cRow.id,
            tenant_id: camp.tenant_id,
            role: roleName,
            team: cRow.tm_id ? { id: cRow.tm_id, name: cRow.tm_name } : null,
          };
        }
      }

      const targetIds: number[] = parseJson(camp.target_ids, []);
      const templateParams = parseJson(camp.template_params, {});
      const recipients = await resolveCampaignAudience(
        camp.tenant_id,
        camp.target_type || 'all',
        targetIds,
        { user: creatorScopeUser }
      );

      const fallbackSender = await queryOne<any>(
        "SELECT id FROM users WHERE tenant_id = ? AND status = 'active' ORDER BY id ASC LIMIT 1",
        [camp.tenant_id]
      );

      await executeCampaignDispatch(
        camp.id,
        { tenant_id: camp.tenant_id, id: camp.created_by ?? fallbackSender?.id ?? null },
        template,
        templateParams,
        recipients
      );
    } catch (err: any) {
      console.error(`Scheduled campaign #${camp.id} execution failed:`, err);
      errors.push(`Campaign #${camp.id}: ${err.message || 'Unknown error'}`);
      await execute(
        "UPDATE campaigns SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'processing'",
        [new Date().toISOString().slice(0, 19).replace('T', ' '), camp.id]
      ).catch(() => {});
    }
  }

  return {
    processed_count: claimedIds.length,
    claimed_ids: claimedIds,
    errors,
  };
}

/**
 * Start a single singleton polling loop for scheduled campaigns in Node.js server runtime.
 */
export function startCampaignScheduler(intervalMs = 15000): void {
  const g = globalThis as any;
  if (g.__ineraktCampaignSchedulerStarted) {
    return;
  }
  g.__ineraktCampaignSchedulerStarted = true;

  const tick = async () => {
    if (g.__ineraktCampaignSchedulerRunning) return;
    g.__ineraktCampaignSchedulerRunning = true;
    try {
      const res = await processDueScheduledCampaigns();
      if (res.processed_count > 0) {
        console.log(
          `[CampaignScheduler] Dispatched ${res.processed_count} scheduled campaign(s):`,
          res.claimed_ids
        );
      }
    } catch (err) {
      console.error('[CampaignScheduler] Tick error:', err);
    } finally {
      g.__ineraktCampaignSchedulerRunning = false;
    }
  };

  const initialTimer = setTimeout(tick, 3000);
  if (typeof (initialTimer as any).unref === 'function') {
    (initialTimer as any).unref();
  }

  const intervalTimer = setInterval(tick, intervalMs);
  if (typeof (intervalTimer as any).unref === 'function') {
    (intervalTimer as any).unref();
  }
  g.__ineraktCampaignSchedulerTimer = intervalTimer;
}
