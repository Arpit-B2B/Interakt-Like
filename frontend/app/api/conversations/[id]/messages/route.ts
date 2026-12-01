import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  requireAuth,
  userCanAccessConversation,
  hasPermission,
  isDepartmentScopedUser,
} from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString, parseJson } from '@/lib/server/db';
import { getWindowDetails, sendMetaWhatsAppMessage } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const conversationId = Number(params.id);

    const conversation = await queryOne<any>(
      `SELECT c.*, co.phone as contact_phone, co.name as contact_name
       FROM conversations c
       JOIN contacts co ON c.contact_id = co.id
       WHERE c.id = ? AND c.tenant_id = ?`,
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const canAccess = await userCanAccessConversation(user, conversation);
    if (!canAccess) {
      return NextResponse.json({ message: 'Unauthorized conversation access.' }, { status: 403 });
    }

    const messages = await query<any>(
      `SELECT m.*, u.id as u_id, u.name as u_name, u.avatar as u_avatar
       FROM messages m
       LEFT JOIN users u ON m.sender_id = u.id
       WHERE m.conversation_id = ? AND m.tenant_id = ?
       ORDER BY m.created_at ASC, m.id ASC`,
      [conversation.id, user.tenant_id]
    );

    const messageIds = messages.map((m) => m.id);
    let attachmentsByMsg: Record<number, any[]> = {};
    if (messageIds.length > 0) {
      const attachRows = await query<any>(
        `SELECT * FROM message_attachments WHERE message_id IN (${messageIds.map(() => '?').join(',')})`,
        messageIds
      );
      for (const a of attachRows) {
        if (!attachmentsByMsg[a.message_id]) attachmentsByMsg[a.message_id] = [];
        attachmentsByMsg[a.message_id].push({
          id: a.id,
          message_id: a.message_id,
          file_name: a.file_name,
          file_path: a.file_path,
          file_type: a.file_type,
          file_size: a.file_size,
        });
      }
    }

    const result = messages
      .map((m) => ({
        id: m.id,
        tenant_id: m.tenant_id,
        conversation_id: m.conversation_id,
        sender_id: m.sender_id,
        direction: m.direction,
        message_type: m.message_type,
        message: m.message,
        status: m.status,
        meta_message_id: m.meta_message_id,
        is_internal_note: Boolean(m.is_internal_note),
        metadata: parseJson<Record<string, any> | null>(m.metadata, null),
        created_at: toIsoString(m.created_at),
        sender: m.u_id
          ? {
              id: m.u_id,
              name: m.u_name,
              avatar: m.u_avatar,
            }
          : null,
        attachments: attachmentsByMsg[m.id] || [],
      }))
      .filter(
        (m) =>
          !Array.isArray(m.metadata?.deleted_for_users) ||
          !m.metadata.deleted_for_users.includes(user.id)
      );

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Messages index error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const conversationId = Number(params.id);

    const conversation = await queryOne<any>(
      `SELECT c.*, co.phone as contact_phone, co.name as contact_name
       FROM conversations c
       JOIN contacts co ON c.contact_id = co.id
       WHERE c.id = ? AND c.tenant_id = ?`,
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const canAccess = await userCanAccessConversation(user, conversation);
    if (!canAccess) {
      return NextResponse.json({ message: 'Unauthorized conversation access.' }, { status: 403 });
    }

    const contentType = request.headers.get('content-type') || '';
    let messageText: string | null = null;
    let messageType: string = 'text';
    let metadata: any = null;
    let uploadedFile: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      messageText = (formData.get('message') as string) || null;
      messageType = (formData.get('message_type') as string) || 'text';
      const metaRaw = formData.get('metadata') as string;
      if (metaRaw) {
        metadata = parseJson(metaRaw, null);
      }
      uploadedFile = (formData.get('file') as File) || (formData.get('attachment') as File) || null;
    } else {
      const json = await request.json();
      messageText = json.message || null;
      messageType = json.message_type || 'text';
      metadata = json.metadata || null;
    }

    if (!uploadedFile && !messageText) {
      return NextResponse.json(
        { message: 'Please provide a message or attach a file.' },
        { status: 422 }
      );
    }

    if (messageType === 'template' && !hasPermission(user, 'send_templates')) {
      return NextResponse.json(
        { message: 'Forbidden: You do not have permission to send WhatsApp templates.' },
        { status: 403 }
      );
    }

    // 24-Hour WhatsApp Service Window Check
    const window = getWindowDetails(conversation.window_expires_at);

    let attachmentData: {
      file_name: string;
      file_path: string;
      file_type: string;
      file_size: number;
    } | null = null;

    if (uploadedFile && uploadedFile.size > 0) {
      const origName = uploadedFile.name;
      const mime = uploadedFile.type || 'application/octet-stream';
      const size = uploadedFile.size;

      if (mime.startsWith('image/')) {
        messageType = 'image';
      } else if (mime.startsWith('audio/')) {
        messageType = 'audio';
      } else if (mime.startsWith('video/')) {
        messageType = 'video';
      } else {
        messageType = 'document';
      }

      // Save file to public/storage/attachments/<tenant_id>/<year>/<month>/<safe_name>
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const relDir = path.join('storage', 'attachments', String(user.tenant_id), String(year), month);
      const publicDir = path.join(process.cwd(), 'public', relDir);

      await fs.promises.mkdir(publicDir, { recursive: true });

      const safeBase = path.basename(origName).replace(/[^a-zA-Z0-9.\-_]/g, '_');
      const randomPrefix = crypto.randomBytes(4).toString('hex');
      const fileName = `${randomPrefix}_${safeBase}`;
      const filePath = path.join(publicDir, fileName);

      const arrayBuffer = await uploadedFile.arrayBuffer();
      await fs.promises.writeFile(filePath, Buffer.from(arrayBuffer));

      const publicUrl = `/${relDir.replace(/\\/g, '/')}/${fileName}`;

      attachmentData = {
        file_name: origName,
        file_path: publicUrl,
        file_type: mime,
        file_size: size,
      };
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const metaPayload = {
      ...(metadata || {}),
      ...(attachmentData
        ? {
            attachment_url: attachmentData.file_path,
            file_name: attachmentData.file_name,
            file_size: attachmentData.file_size,
            mime_type: attachmentData.file_type,
          }
        : {}),
    };

    const finalMessageText = messageText || attachmentData?.file_name || '';

    // Dispatch directly to Meta WhatsApp Cloud API
    let metaMessageId: string | null = null;
    let msgStatus: string = 'sent';

    if (conversation.contact_phone) {
      const isTemplate = messageType === 'template';
      const scopedUser = isDepartmentScopedUser(user);
      let templateName = isTemplate ? metadata?.template_name : undefined;
      let templateLanguage = isTemplate ? (metadata?.template_language || 'en_US') : undefined;
      let components = isTemplate ? metadata?.components : undefined;

      if (isTemplate && scopedUser) {
        if (templateName) {
          const ownedTpl = await queryOne<any>(
            'SELECT id, name, language FROM templates WHERE tenant_id = ? AND name = ? AND created_by = ? LIMIT 1',
            [user.tenant_id, templateName, user.id]
          );
          if (!ownedTpl) {
            return NextResponse.json(
              { message: 'Forbidden: You can only send WhatsApp templates that you created.' },
              { status: 403 }
            );
          }
          templateLanguage = ownedTpl.language || templateLanguage;
        } else {
          const ownedFallbackTpl = await queryOne<any>(
            "SELECT name, language FROM templates WHERE tenant_id = ? AND created_by = ? AND status = 'approved' AND name != 'hello_world' ORDER BY id ASC LIMIT 1",
            [user.tenant_id, user.id]
          );
          if (!ownedFallbackTpl) {
            return NextResponse.json(
              { message: 'You have no approved templates of your own. Create a template first to send template messages.' },
              { status: 422 }
            );
          }
          templateName = ownedFallbackTpl.name;
          templateLanguage = ownedFallbackTpl.language || 'en_US';
        }
      } else if (isTemplate && !templateName) {
        const approvedTpl = await queryOne<any>(
          "SELECT name, language FROM templates WHERE tenant_id = ? AND status = 'approved' AND name != 'hello_world' ORDER BY id ASC LIMIT 1",
          [user.tenant_id]
        );
        if (approvedTpl) {
          templateName = approvedTpl.name;
          templateLanguage = approvedTpl.language || 'en_US';
        }
      }

      const metaResult = await sendMetaWhatsAppMessage({
        tenantId: user.tenant_id,
        toPhone: conversation.contact_phone,
        messageType: messageType as any,
        text: finalMessageText,
        templateName,
        templateLanguage,
        components,
        skipTemplateFallback: scopedUser,
        mediaUrl: attachmentData?.file_path
          ? `https://scuttle-surfboard-sixteen.ngrok-free.dev${attachmentData.file_path}`
          : undefined,
      });

      if (metaResult.success && metaResult.metaMessageId) {
        metaMessageId = metaResult.metaMessageId;
        msgStatus = 'sent';
      } else if (!metaResult.success) {
        console.warn('Meta delivery warning:', metaResult.error);
        const errMsg = metaResult.error || '';
        // If Meta blocked due to 24-hr window
        if (errMsg.includes('131047') || errMsg.toLowerCase().includes('window') || errMsg.toLowerCase().includes('re-engagement')) {
          return NextResponse.json(
            {
              message: 'WhatsApp 24-Hour Service Window is closed. Please send an approved WhatsApp Template to re-open the conversation.',
              code: 'WINDOW_EXPIRED',
              window,
            },
            { status: 422 }
          );
        }
        // If recipient not registered in Meta developer test list
        if (errMsg.includes('131030') || errMsg.toLowerCase().includes('recipient')) {
          return NextResponse.json(
            {
              message: `Meta Cloud API (Dev Mode): ${conversation.contact_phone} is not added as a verified recipient in your Meta Developer App.`,
              code: 'META_RECIPIENT_NOT_ALLOWED',
            },
            { status: 422 }
          );
        }
        return NextResponse.json(
          {
            message: `Meta API Error: ${errMsg}`,
            code: 'META_API_ERROR',
          },
          { status: 422 }
        );
      }
    }

    const msgRes = await execute(
      `INSERT INTO messages (tenant_id, conversation_id, sender_id, direction, message_type, message, status, meta_message_id, is_internal_note, metadata, created_at, updated_at)
       VALUES (?, ?, ?, 'outbound', ?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        user.tenant_id,
        conversation.id,
        user.id,
        messageType,
        finalMessageText,
        msgStatus,
        metaMessageId,
        JSON.stringify(metaPayload),
        nowStr,
        nowStr,
      ]
    );

    const messageId = msgRes.insertId;

    if (attachmentData) {
      await execute(
        `INSERT INTO message_attachments (tenant_id, message_id, file_name, file_path, file_type, file_size, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          user.tenant_id,
          messageId,
          attachmentData.file_name,
          attachmentData.file_path,
          attachmentData.file_type,
          attachmentData.file_size,
          nowStr,
          nowStr,
        ]
      );
    }

    // Successfully sent message opens or extends the 24-hour window
    const newWindowExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
    await execute(
      'UPDATE conversations SET last_message_at = ?, window_expires_at = ?, updated_at = ? WHERE id = ?',
      [nowStr, newWindowExpiry, nowStr, conversation.id]
    );

    const updatedWindowDetails = getWindowDetails(newWindowExpiry);

    return NextResponse.json(
      {
        message: 'Message sent successfully',
        data: {
          id: messageId,
          tenant_id: user.tenant_id,
          conversation_id: conversation.id,
          sender_id: user.id,
          direction: 'outbound',
          message_type: messageType,
          message: finalMessageText,
          status: msgStatus,
          meta_message_id: metaMessageId,
          is_internal_note: false,
          metadata: metaPayload,
          created_at: toIsoString(nowStr),
          sender: {
            id: user.id,
            name: user.name,
            avatar: user.avatar,
          },
          attachments: attachmentData
            ? [
                {
                  id: 1,
                  message_id: messageId,
                  ...attachmentData,
                },
              ]
            : [],
        },
        conversation: {
          ...conversation,
          last_message_at: toIsoString(nowStr),
          window_expires_at: toIsoString(newWindowExpiry),
          window_details: updatedWindowDetails,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Send message error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
