import fs from 'fs';
import path from 'path';
import { query, queryOne, execute, toIsoString, parseJson } from './db';
import { decryptSecret, verifyHmacSha256Signature } from './crypto';

export interface WhatsAppWindowDetails {
  is_active: boolean;
  status: 'active' | 'expiring_soon' | 'closed';
  seconds_remaining: number;
  time_remaining_formatted: string;
  warning: string | null;
  can_send_freeform: boolean;
  expires_at: string | null;
}

export function getWindowDetails(windowExpiresAt: string | null | undefined): WhatsAppWindowDetails {
  if (!windowExpiresAt) {
    return {
      is_active: false,
      status: 'closed',
      seconds_remaining: 0,
      time_remaining_formatted: '0m',
      warning: '24-Hour Window Closed. Only approved WhatsApp templates can be sent.',
      can_send_freeform: false,
      expires_at: null,
    };
  }

  const normalizedIso = toIsoString(windowExpiresAt) || windowExpiresAt;
  const expiresTime = new Date(normalizedIso).getTime();
  const now = Date.now();

  if (now >= expiresTime) {
    return {
      is_active: false,
      status: 'closed',
      seconds_remaining: 0,
      time_remaining_formatted: '0m',
      warning: '24-Hour Window Closed. Only approved WhatsApp templates can be sent.',
      can_send_freeform: false,
      expires_at: new Date(expiresTime).toISOString(),
    };
  }

  const diffInSeconds = Math.floor((expiresTime - now) / 1000);
  const hours = Math.floor(diffInSeconds / 3600);
  const minutes = Math.floor((diffInSeconds % 3600) / 60);

  const formatted = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  const isExpiringSoon = diffInSeconds <= 1800; // 30 mins

  return {
    is_active: true,
    status: isExpiringSoon ? 'expiring_soon' : 'active',
    seconds_remaining: diffInSeconds,
    time_remaining_formatted: formatted,
    warning: isExpiringSoon
      ? `Window expires in ${formatted}. Send pending messages or quotations soon.`
      : null,
    can_send_freeform: true,
    expires_at: new Date(expiresTime).toISOString(),
  };
}

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): { valid: boolean; status: number; reason?: string } {
  const appSecret = (process.env.META_APP_SECRET || process.env.WHATSAPP_APP_SECRET || '').trim();

  if (!appSecret) {
    if (process.env.NODE_ENV !== 'production' && process.env.WHATSAPP_ALLOW_UNSIGNED_WEBHOOKS === 'true') {
      console.warn(
        'WHATSAPP_ALLOW_UNSIGNED_WEBHOOKS=true is enabled in non-production mode; skipping X-Hub-Signature-256 check.'
      );
      return { valid: true, status: 200 };
    }
    return {
      valid: false,
      status: 503,
      reason: 'META_APP_SECRET is not configured on the server.',
    };
  }

  if (!signatureHeader) {
    return {
      valid: false,
      status: 401,
      reason: 'Missing X-Hub-Signature-256 header.',
    };
  }

  if (!verifyHmacSha256Signature(rawBody, signatureHeader, appSecret)) {
    return {
      valid: false,
      status: 401,
      reason: 'Invalid X-Hub-Signature-256 signature.',
    };
  }

  return { valid: true, status: 200 };
}

/**
 * Fetch and decrypt the active WhatsApp Cloud API credentials for a tenant.
 */
export async function getConnectedWhatsAppAccount(tenantId: number): Promise<{
  id: number;
  tenant_id: number;
  phone_number_id: string;
  whatsapp_business_account_id: string | null;
  display_phone_number: string | null;
  access_token: string;
  webhook_verify_token: string | null;
  status: string;
} | null> {
  const account = await queryOne<any>(
    "SELECT id, tenant_id, phone_number_id, whatsapp_business_account_id, display_phone_number, encrypted_access_token, webhook_verify_token, status FROM whatsapp_accounts WHERE tenant_id = ? AND status = 'connected' LIMIT 1",
    [tenantId]
  );

  if (!account) return null;

  return {
    ...account,
    access_token: decryptSecret(account.encrypted_access_token),
  };
}

export async function verifyMetaWebhook(
  mode: string | null,
  token: string | null,
  challenge: string | null
): Promise<string | null> {
  const defaultVerifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || 'waba_webhook_secret_token';

  if (mode === 'subscribe' && token === defaultVerifyToken) {
    return challenge;
  }

  if (token) {
    const account = await queryOne<any>(
      'SELECT id FROM whatsapp_accounts WHERE webhook_verify_token = ? LIMIT 1',
      [token]
    );
    if (account && mode === 'subscribe') {
      return challenge;
    }
  }

  return null;
}

/**
 * Resolve a local /storage/... or /samples/... path to a public HTTPS URL (via ngrok or env)
 */
export async function resolvePublicMediaUrl(filePathOrUrl: string): Promise<string> {
  if (!filePathOrUrl) return filePathOrUrl;
  if (filePathOrUrl.startsWith('http://') || filePathOrUrl.startsWith('https://')) {
    return filePathOrUrl;
  }
  const normalizedPath = filePathOrUrl.startsWith('/') ? filePathOrUrl : `/${filePathOrUrl}`;
  if (process.env.NEXT_PUBLIC_APP_URL && process.env.NEXT_PUBLIC_APP_URL.startsWith('https://')) {
    return `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}${normalizedPath}`;
  }
  try {
    const res = await fetch('http://127.0.0.1:4040/api/tunnels', {
      signal: AbortSignal.timeout(400),
    });
    if (res.ok) {
      const data = await res.json();
      const httpsTunnel = data?.tunnels?.find((t: any) =>
        String(t.public_url || '').startsWith('https://')
      );
      if (httpsTunnel?.public_url) {
        return `${String(httpsTunnel.public_url).replace(/\/$/, '')}${normalizedPath}`;
      }
    }
  } catch {
    // ignore local ngrok lookup error
  }
  return `https://scuttle-surfboard-sixteen.ngrok-free.dev${normalizedPath}`;
}

/**
 * Upload a local file from /public to Meta WhatsApp Media API and return its persistent media_id
 */
export async function uploadMediaToMeta({
  tenantId,
  localFilePath,
  mimeType,
  fileName,
}: {
  tenantId: number;
  localFilePath: string;
  mimeType?: string;
  fileName?: string;
}): Promise<{ success: boolean; mediaId?: string; error?: string }> {
  try {
    const account = await getConnectedWhatsAppAccount(tenantId);

    if (!account?.phone_number_id || !account?.access_token) {
      return { success: false, error: 'No active WhatsApp Cloud API account connected.' };
    }

    const publicRoot = path.resolve(process.cwd(), 'public');
    const rel = localFilePath.replace(/^\/+/, '');
    const resolvedFile = path.resolve(publicRoot, rel);
    if (!resolvedFile.startsWith(publicRoot + path.sep)) {
      return { success: false, error: 'Invalid media file path.' };
    }

    const fileBuffer = await fs.promises.readFile(resolvedFile);
    const resolvedName = fileName || path.basename(resolvedFile);
    const ext = path.extname(resolvedName).toLowerCase();
    const resolvedMime =
      mimeType ||
      (ext === '.pdf'
        ? 'application/pdf'
        : ext === '.png'
        ? 'image/png'
        : ext === '.webp'
        ? 'image/webp'
        : ext === '.mp4'
        ? 'video/mp4'
        : ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : 'application/octet-stream');

    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', resolvedMime);
    form.append('file', new Blob([fileBuffer], { type: resolvedMime }), resolvedName);

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.phone_number_id)}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.access_token}`,
        },
        body: form,
      }
    );

    const metaData = await metaRes.json();
    if (!metaRes.ok || metaData.error || !metaData.id) {
      return {
        success: false,
        error: metaData.error?.message || 'Failed to upload media to Meta WhatsApp API.',
      };
    }

    return { success: true, mediaId: metaData.id };
  } catch (err: any) {
    return { success: false, error: err.message || 'Media upload error.' };
  }
}

/**
 * Dispatch an outbound message via Meta WhatsApp Cloud API
 */
export async function sendMetaWhatsAppMessage({
  tenantId,
  toPhone,
  messageType,
  text,
  templateName,
  templateLanguage = 'en_US',
  components,
  mediaUrl,
  skipTemplateFallback = false,
}: {
  tenantId: number;
  toPhone: string;
  messageType: 'text' | 'template' | 'image' | 'document' | 'audio' | 'video';
  text?: string;
  templateName?: string;
  templateLanguage?: string;
  components?: any[];
  mediaUrl?: string;
  skipTemplateFallback?: boolean;
}): Promise<{ success: boolean; metaMessageId?: string; error?: string }> {
  try {
    const account = await getConnectedWhatsAppAccount(tenantId);

    if (!account || !account.phone_number_id || !account.access_token) {
      return { success: false, error: 'No active WhatsApp Cloud API account connected in workspace settings.' };
    }

    // Clean recipient phone number (Meta expects E.164 digits without plus or spaces)
    let cleanPhone = toPhone.replace(/[^0-9]/g, '');
    if (cleanPhone.length === 10 && !cleanPhone.startsWith('91')) {
      cleanPhone = `91${cleanPhone}`;
    }

    let payload: any = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
    };

    if (messageType === 'template') {
      let tName = templateName;
      let tLang = templateLanguage || 'en_US';

      if (!skipTemplateFallback && (!tName || tName === 'hello_world')) {
        // Prefer first approved custom business template
        const fallbackTpl = await queryOne<any>(
          "SELECT name, language FROM templates WHERE tenant_id = ? AND status = 'approved' AND name != 'hello_world' ORDER BY id ASC LIMIT 1",
          [tenantId]
        );
        if (fallbackTpl) {
          tName = fallbackTpl.name;
          tLang = fallbackTpl.language || tLang;
        } else {
          tName = tName || 'hello_world';
        }
      }

      payload.type = 'template';
      payload.template = {
        name: tName,
        language: {
          code: tLang,
        },
        ...(components && components.length > 0 ? { components } : {}),
      };
    } else if (messageType === 'image' && mediaUrl) {
      payload.type = 'image';
      payload.image = {
        link: mediaUrl,
        ...(text ? { caption: text } : {}),
      };
    } else if (messageType === 'document' && mediaUrl) {
      payload.type = 'document';
      payload.document = {
        link: mediaUrl,
        ...(text ? { caption: text } : {}),
      };
    } else {
      payload.type = 'text';
      payload.text = {
        preview_url: false,
        body: text || '',
      };
    }

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.phone_number_id)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const metaData = await metaRes.json();

    if (!metaRes.ok || metaData.error) {
      console.error('Meta Send Error:', metaData.error);
      return {
        success: false,
        error: metaData.error?.message || 'Meta Cloud API rejected the message.',
      };
    }

    const metaMessageId = metaData.messages?.[0]?.id;
    return {
      success: true,
      metaMessageId,
    };
  } catch (err: any) {
    console.error('sendMetaWhatsAppMessage exception:', err);
    return {
      success: false,
      error: err.message || 'Network error while contacting Meta WhatsApp API.',
    };
  }
}

/**
 * Dispatch or retract an emoji reaction on WhatsApp via Meta Cloud API
 */
export async function sendMetaReaction({
  tenantId,
  toPhone,
  metaMessageId,
  emoji,
}: {
  tenantId: number;
  toPhone: string;
  metaMessageId: string;
  emoji: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const account = await getConnectedWhatsAppAccount(tenantId);

    if (!account?.phone_number_id || !account?.access_token) {
      return { success: false, error: 'No active WhatsApp account connected.' };
    }

    let cleanPhone = toPhone.replace(/[^0-9]/g, '');
    if (cleanPhone.length === 10 && !cleanPhone.startsWith('91')) {
      cleanPhone = `91${cleanPhone}`;
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanPhone,
      type: 'reaction',
      reaction: {
        message_id: metaMessageId,
        emoji: emoji || '', // empty string removes the reaction in WhatsApp
      },
    };

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.phone_number_id)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const metaData = await metaRes.json();
    if (!metaRes.ok || metaData.error) {
      console.warn('Meta reaction dispatch error:', metaData.error);
      return { success: false, error: metaData.error?.message || 'Meta rejected reaction' };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function processWebhookEvent(payload: any): Promise<void> {
  const entries = payload?.entry || [];

  for (const entry of entries) {
    const changes = entry?.changes || [];

    for (const change of changes) {
      const field = change?.field;
      const value = change?.value || {};

      // 1. Handle WABA-level events: message_template_status_update
      if (field === 'message_template_status_update') {
        const wabaId = entry?.id;
        const event = String(value?.event || '').toUpperCase(); // APPROVED, REJECTED, PAUSED
        const templateId = String(value?.message_template_id || '');
        const templateName = value?.message_template_name;
        const templateLanguage = value?.message_template_language || 'en_US';

        const account = await queryOne<any>(
          'SELECT tenant_id FROM whatsapp_accounts WHERE whatsapp_business_account_id = ? LIMIT 1',
          [wabaId]
        );

        if (account) {
          const tenantId = account.tenant_id;
          let newStatus: 'approved' | 'rejected' | 'submitted' = 'submitted';
          if (event === 'APPROVED' || event === 'PAUSED') {
            newStatus = 'approved';
          } else if (event === 'REJECTED') {
            newStatus = 'rejected';
          }

          const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

          await execute(
            `UPDATE templates 
             SET status = ?, meta_template_id = ?, updated_at = ?
             WHERE tenant_id = ? AND (meta_template_id = ? OR (name = ? AND language = ?))`,
            [newStatus, templateId, nowStr, tenantId, templateId, templateName, templateLanguage]
          );
        }
        continue;
      }

      // 2. Handle phone-number level events (messages, message statuses)
      const metadata = value?.metadata || {};
      const phoneNumberId = metadata?.phone_number_id;

      if (!phoneNumberId) continue;

      const account = await queryOne<any>(
        'SELECT tenant_id FROM whatsapp_accounts WHERE phone_number_id = ? LIMIT 1',
        [phoneNumberId]
      );

      if (!account) {
        console.warn(`WhatsApp Webhook: No account found for phone_number_id ${phoneNumberId}`);
        continue;
      }

      const tenantId = account.tenant_id;

      // Handle incoming messages
      if (value.messages && Array.isArray(value.messages)) {
        await handleIncomingMessages(value, tenantId);
      }

      // Handle message statuses (sent, delivered, read, failed)
      if (value.statuses && Array.isArray(value.statuses)) {
        await handleStatusUpdates(value.statuses, tenantId);
      }
    }
  }
}

async function handleIncomingMessages(value: any, tenantId: number): Promise<void> {
  const contactsData = value.contacts || [];
  const profileName = contactsData[0]?.profile?.name || 'WhatsApp User';
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const windowExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  for (const msg of value.messages) {
    const metaMessageId = msg.id;
    const fromNumber = msg.from;
    const type = msg.type || 'text';

    if (!fromNumber || !metaMessageId) continue;

    // Handle inbound message revocation ("Delete for everyone" from customer)
    const revokeOriginalId =
      (type === 'revoke' && msg.revoke?.original_message_id) ||
      (type === 'unsupported' &&
        msg.unsupported?.type === 'revoke' &&
        (msg.unsupported?.original_message_id || msg.context?.id)) ||
      null;

    if (revokeOriginalId) {
      const targetMsg = await queryOne<any>(
        'SELECT id, metadata FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
        [tenantId, revokeOriginalId]
      );
      if (targetMsg) {
        const meta: any = parseJson(targetMsg.metadata, {});
        meta.is_deleted = true;
        meta.deleted_scope = 'everyone';
        meta.deleted_by = profileName;
        meta.deleted_by_customer = true;
        meta.deleted_at = now;
        meta.revoke_event_id = metaMessageId;
        delete meta.attachment_url;
        delete meta.file_name;

        await execute(
          'UPDATE messages SET message = ?, metadata = ?, updated_at = ? WHERE id = ?',
          ['🚫 This message was deleted', JSON.stringify(meta), now, targetMsg.id]
        );
      }
      continue;
    }

    // Handle inbound emoji reaction
    if (type === 'reaction' && msg.reaction?.message_id) {
      const targetMetaId = msg.reaction.message_id;
      const emoji = msg.reaction.emoji;
      const targetMsg = await queryOne<any>(
        'SELECT id, metadata FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
        [tenantId, targetMetaId]
      );
      if (targetMsg) {
        const meta: any = parseJson(targetMsg.metadata, {});
        let reactions: any[] = meta.reactions || [];
        if (!emoji) {
          // Empty emoji means reaction removed
          reactions = reactions.filter((r: any) => r.from !== fromNumber);
        } else {
          const existingIdx = reactions.findIndex((r: any) => r.from === fromNumber);
          if (existingIdx >= 0) {
            reactions[existingIdx] = { emoji, from: fromNumber, name: profileName, at: now };
          } else {
            reactions.push({ emoji, from: fromNumber, name: profileName, at: now });
          }
        }
        meta.reactions = reactions;
        await execute('UPDATE messages SET metadata = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(meta),
          now,
          targetMsg.id,
        ]);
      }
      continue;
    }

    // Deduplication check
    const existing = await queryOne(
      'SELECT id FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
      [tenantId, metaMessageId]
    );

    if (existing) continue;

    // Contact upsert with canonical phone formatting
    const formattedFrom = fromNumber.startsWith('+') ? fromNumber : `+${fromNumber}`;
    let contact = await queryOne<any>(
      'SELECT id FROM contacts WHERE tenant_id = ? AND (phone = ? OR phone = ?) LIMIT 1',
      [tenantId, formattedFrom, fromNumber]
    );

    if (!contact) {
      try {
        const contactRes = await execute(
          `INSERT INTO contacts (tenant_id, name, phone, status, lead_score, lead_category, source, last_interaction_at, created_at, updated_at)
           VALUES (?, ?, ?, 'lead', 20, 'warm', 'WhatsApp Inbound', ?, ?, ?)`,
          [tenantId, profileName, formattedFrom, now, now, now]
        );
        contact = { id: contactRes.insertId };
      } catch (insertErr: any) {
        // In case of concurrent inbound message race condition
        contact = await queryOne<any>(
          'SELECT id FROM contacts WHERE tenant_id = ? AND (phone = ? OR phone = ?) LIMIT 1',
          [tenantId, formattedFrom, fromNumber]
        );
      }
    } else {
      await execute('UPDATE contacts SET last_interaction_at = ? WHERE id = ?', [now, contact.id]);
    }

    // Conversation upsert
    let conversation = await queryOne<any>(
      'SELECT id, unread_count FROM conversations WHERE tenant_id = ? AND contact_id = ? LIMIT 1',
      [tenantId, contact.id]
    );

    if (!conversation) {
      const convRes = await execute(
        `INSERT INTO conversations (tenant_id, contact_id, status, last_message_at, window_expires_at, unread_count, created_at, updated_at)
         VALUES (?, ?, 'open', ?, ?, 1, ?, ?)`,
        [tenantId, contact.id, now, windowExpiry, now, now]
      );
      conversation = { id: convRes.insertId, unread_count: 1 };
    } else {
      await execute(
        `UPDATE conversations 
         SET status = 'open', last_message_at = ?, window_expires_at = ?, unread_count = unread_count + 1, updated_at = ?
         WHERE id = ?`,
        [now, windowExpiry, now, conversation.id]
      );
    }

    // Extract text body
    let textBody = '';
    if (type === 'text') {
      textBody = msg.text?.body || '';
    } else if (type === 'button') {
      textBody = msg.button?.text || msg.button?.payload || '[Button Reply]';
    } else if (type === 'interactive') {
      textBody =
        msg.interactive?.button_reply?.title ||
        msg.interactive?.list_reply?.title ||
        '[Interactive Reply]';
    } else if (type === 'image') {
      textBody = msg.image?.caption || '[Image]';
    } else if (type === 'document') {
      textBody = msg.document?.filename || '[Document]';
    } else if (type === 'unsupported' && msg.unsupported?.type === 'revoke') {
      textBody = '🚫 Customer deleted a message on WhatsApp';
    } else {
      textBody = `[${type.charAt(0).toUpperCase() + type.slice(1)} message]`;
    }

    // Automatic WhatsApp Opt-Out / Opt-In keyword detection
    const normalizedKeyword = textBody.trim().toUpperCase().replace(/[.!?]+$/, '');
    const OPT_OUT_KEYWORDS = new Set([
      'STOP',
      'STOP ALL',
      'STOP PROMOTIONS',
      'UNSUBSCRIBE',
      'OPT OUT',
      'OPTOUT',
      'CANCEL',
      'QUIT',
      'END',
    ]);
    const OPT_IN_KEYWORDS = new Set([
      'START',
      'SUBSCRIBE',
      'OPT IN',
      'OPTIN',
      'UNSTOP',
      'RESUME',
    ]);

    if (OPT_OUT_KEYWORDS.has(normalizedKeyword)) {
      await execute(
        `UPDATE contacts
         SET opt_in_status = 'opted_out',
             opt_in_source = 'WhatsApp Keyword',
             opt_in_updated_at = ?,
             opt_out_reason = ?,
             updated_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [now, `Customer replied: ${textBody.trim().slice(0, 100)}`, now, contact.id, tenantId]
      );
    } else if (OPT_IN_KEYWORDS.has(normalizedKeyword)) {
      await execute(
        `UPDATE contacts
         SET opt_in_status = 'opted_in',
             opt_in_source = 'WhatsApp Keyword',
             opt_in_updated_at = ?,
             opt_out_reason = NULL,
             updated_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [now, now, contact.id, tenantId]
      );
    }

    // Insert message
    await execute(
      `INSERT INTO messages (tenant_id, conversation_id, sender_id, direction, message_type, message, status, meta_message_id, is_internal_note, metadata, created_at, updated_at)
       VALUES (?, ?, NULL, 'inbound', ?, ?, 'delivered', ?, 0, ?, ?, ?)`,
      [
        tenantId,
        conversation.id,
        type === 'text' || type === 'button' || type === 'interactive' || type === 'unsupported'
          ? 'text'
          : 'document',
        textBody,
        metaMessageId,
        JSON.stringify(msg),
        now,
        now,
      ]
    );
  }
}

const MESSAGE_STATUS_RANK: Record<string, number> = {
  failed: 0,
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

async function handleStatusUpdates(statuses: any[], tenantId: number): Promise<void> {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  for (const statusObj of statuses) {
    const metaMessageId = statusObj.id;
    const newStatus = statusObj.status; // sent, delivered, read, failed
    const errorObj = statusObj.errors?.[0] || null;

    if (!metaMessageId || !newStatus) continue;

    // 1. Update messages table monotonically so out-of-order Meta webhooks never downgrade read -> delivered -> sent
    const msg = await queryOne<any>(
      'SELECT id, status, metadata FROM messages WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
      [tenantId, metaMessageId]
    );

    if (msg) {
      const meta: any = parseJson(msg.metadata, {});
      const currentStatus = String(msg.status || 'pending');
      const currentRank = MESSAGE_STATUS_RANK[currentStatus] ?? 0;
      const incomingRank = MESSAGE_STATUS_RANK[newStatus] ?? -1;

      if (newStatus === 'failed' && errorObj) {
        meta.error = {
          code: errorObj.code || 0,
          title: errorObj.title || 'Delivery Failure',
          message: errorObj.message || errorObj.error_data?.details || 'Message could not be delivered by Meta',
          details: errorObj.error_data?.details || null,
        };
        meta.failed_at = meta.failed_at || now;
      } else if (newStatus === 'sent') {
        meta.sent_at = meta.sent_at || now;
      } else if (newStatus === 'delivered') {
        meta.delivered_at = meta.delivered_at || now;
      } else if (newStatus === 'read') {
        meta.delivered_at = meta.delivered_at || now;
        meta.read_at = meta.read_at || now;
      }

      const shouldUpdateStatus =
        newStatus === 'failed'
          ? currentRank < 2
          : incomingRank > currentRank;
      const nextStatus = shouldUpdateStatus ? newStatus : currentStatus;

      await execute(
        'UPDATE messages SET status = ?, metadata = ?, updated_at = ? WHERE id = ?',
        [nextStatus, JSON.stringify(meta), now, msg.id]
      );
    } else {
      await execute(
        `UPDATE messages
         SET status = CASE
           WHEN ? = 'read' THEN 'read'
           WHEN ? = 'delivered' AND status != 'read' THEN 'delivered'
           WHEN ? = 'sent' AND status NOT IN ('delivered', 'read') THEN 'sent'
           WHEN ? = 'failed' AND status NOT IN ('delivered', 'read') THEN 'failed'
           ELSE status
         END,
         updated_at = ?
         WHERE tenant_id = ? AND meta_message_id = ?`,
        [newStatus, newStatus, newStatus, newStatus, now, tenantId, metaMessageId]
      );
    }

    // 2. Update campaign_recipients table if part of a campaign (without downgrading read/delivered)
    const errorDetails = errorObj?.error_data?.details ? ` — ${errorObj.error_data.details}` : '';
    const errorCodePrefix = errorObj?.code ? `[#${errorObj.code}] ` : '';
    const errorStr = errorObj
      ? `${errorCodePrefix}${errorObj.title || errorObj.message || 'Delivery failed'}${errorDetails}`
      : null;
    await execute(
      `UPDATE campaign_recipients 
       SET status = CASE
             WHEN ? = 'read' THEN 'read'
             WHEN ? = 'delivered' AND status != 'read' THEN 'delivered'
             WHEN ? = 'sent' AND status NOT IN ('delivered', 'read') THEN 'sent'
             WHEN ? = 'failed' AND status NOT IN ('delivered', 'read') THEN 'failed'
             ELSE status
           END,
           delivered_at = CASE WHEN (? = 'delivered' OR ? = 'read') THEN COALESCE(delivered_at, ?) ELSE delivered_at END,
           read_at = CASE WHEN ? = 'read' THEN COALESCE(read_at, ?) ELSE read_at END,
           error_message = COALESCE(?, error_message),
           updated_at = ?
       WHERE tenant_id = ? AND meta_message_id = ?`,
      [
        newStatus,
        newStatus,
        newStatus,
        newStatus,
        newStatus,
        newStatus,
        now,
        newStatus,
        now,
        errorStr,
        now,
        tenantId,
        metaMessageId,
      ]
    );

    // 3. Recalculate parent campaign delivery/read/failed metrics if matched
    const recipient = await queryOne<any>(
      'SELECT campaign_id FROM campaign_recipients WHERE tenant_id = ? AND meta_message_id = ? LIMIT 1',
      [tenantId, metaMessageId]
    );

    if (recipient?.campaign_id) {
      await execute(
        `UPDATE campaigns c
         SET sent_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND status IN ('sent', 'delivered', 'read')),
             delivered_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND (status = 'delivered' OR status = 'read')),
             read_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND status = 'read'),
             failed_count = (SELECT COUNT(*) FROM campaign_recipients WHERE campaign_id = c.id AND status = 'failed'),
             updated_at = ?
         WHERE id = ?`,
        [now, recipient.campaign_id]
      );
    }
  }
}
