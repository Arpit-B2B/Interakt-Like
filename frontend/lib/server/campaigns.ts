import { query, queryOne, execute, parseJson } from './db';
import { sendMetaWhatsAppMessage } from './whatsapp';

export async function executeCampaignDispatch(
  campaignId: number,
  user: any,
  template: any,
  templateParams: Record<string, string>,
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

  const headerData = typeof template.header === 'string' ? parseJson(template.header, null) : template.header;

  for (const recipient of recipients) {
    try {
      // 1. Personalize message template text for local database record
      let renderedText = template.body || '';

      // Replace variable mappings: {{1}}, {{2}}, etc.
      for (const [varNum, mappedVal] of Object.entries(templateParams)) {
        let val = mappedVal;
        if (val === '{{contact.name}}' || val === 'Name' || !val) {
          val = recipient.name || 'Valued Customer';
        } else if (val === '{{contact.phone}}' || val === 'Phone') {
          val = recipient.phone || '';
        }
        renderedText = renderedText.replace(new RegExp(`\\{\\{${varNum}\\}\\}`, 'g'), val);
      }
      renderedText = renderedText.replace(/\{\{1\}\}/g, recipient.name || 'Valued Customer');

      // 2. Build Meta template components payload
      const components: any[] = [];

      // Body parameters
      const bodyParams: any[] = [];
      const varKeys = Object.keys(templateParams).sort((a, b) => Number(a) - Number(b));
      if (varKeys.length > 0) {
        for (const k of varKeys) {
          let textVal = templateParams[k];
          if (textVal === '{{contact.name}}' || textVal === 'Name' || !textVal) {
            textVal = recipient.name || 'Valued Customer';
          } else if (textVal === '{{contact.phone}}' || textVal === 'Phone') {
            textVal = recipient.phone || '';
          }
          bodyParams.push({ type: 'text', text: textVal });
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

      // Header parameters (if media header present)
      if (headerData && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerData.type)) {
        const handle = headerData.example?.header_handle?.[0];
        if (handle) {
          const paramType = headerData.type.toLowerCase();
          components.push({
            type: 'header',
            parameters: [
              {
                type: paramType,
                [paramType]: { link: handle },
              },
            ],
          });
        }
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

        // Record outbound message in messages table
        const msgRes = await execute(
          `INSERT INTO messages 
           (tenant_id, conversation_id, sender_id, direction, message_type, message, status, meta_message_id, metadata, created_at, updated_at)
           VALUES (?, ?, ?, 'outbound', 'template', ?, 'sent', ?, ?, ?, ?)`,
          [
            user.tenant_id,
            conv.id,
            user.id,
            renderedText,
            metaMsgId,
            JSON.stringify({ campaign_id: campaignId, template_name: template.name }),
            msgNow,
            msgNow,
          ]
        );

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
        const errMsg = metaResult.error || 'Meta Cloud API rejected message dispatch';
        const failNow = utcNow();
        failedCount++;

        await execute(
          `INSERT INTO campaign_recipients 
           (tenant_id, campaign_id, contact_id, phone, status, error_message, created_at)
           VALUES (?, ?, ?, ?, 'failed', ?, ?)`,
          [user.tenant_id, campaignId, recipient.id, recipient.phone, errMsg, failNow]
        );
      }
    } catch (err: any) {
      console.error(`Failed to send campaign message to ${recipient.phone}:`, err);
      const errNow = utcNow();
      failedCount++;
      await execute(
        `INSERT INTO campaign_recipients 
         (tenant_id, campaign_id, contact_id, phone, status, error_message, created_at)
         VALUES (?, ?, ?, ?, 'failed', ?, ?)`,
        [user.tenant_id, campaignId, recipient.id, recipient.phone, err.message || 'Dispatch failure', errNow]
      );
    }
  }

  const endStr = utcNow();

  // 5. Finalize campaign status and counters
  await execute(
    `UPDATE campaigns
     SET status = 'completed',
         completed_at = ?,
         sent_count = ?,
         delivered_count = ?,
         read_count = ?,
         failed_count = ?,
         updated_at = ?
     WHERE id = ?`,
    [endStr, sentCount, deliveredCount, readCount, failedCount, endStr, campaignId]
  );
}
