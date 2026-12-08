import { NextResponse } from 'next/server';
import {
  requireAuth,
  userCanAccessConversation,
  hasPermission,
  isDepartmentScopedUser,
} from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString, parseJson } from '@/lib/server/db';
import {
  getConversationWindowDetails,
  sendMetaWhatsAppMessage,
  resolvePublicMediaUrl,
  getRequestBaseUrl,
  uploadMediaToMeta,
  resolveTemplateMediaHeaderParam,
} from '@/lib/server/whatsapp';
import { MediaUploadValidationError, processAndSaveUploadedMedia } from '@/lib/server/media';
import { notifyOutboundWhatsAppPush } from '@/lib/server/push';
import { mergeMissingTemplateComponents, type MetaTemplateSendComponent } from '@/lib/templateParams';
import { resolveWhatsAppError } from '@/lib/whatsappErrors';
import type { WhatsAppTemplateButton, WhatsAppTemplateHeader } from '@/lib/types';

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
    let expectedUploadType: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      messageText = (formData.get('message') as string) || null;
      messageType = (formData.get('message_type') as string) || 'text';
      expectedUploadType = formData.get('expected_type')
        ? String(formData.get('expected_type'))
        : null;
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

    const preuploaded = metadata?.preuploaded_media;
    const preuploadedPath =
      typeof preuploaded?.file_path === 'string' &&
      /^\/(storage|samples)\//.test(preuploaded.file_path) &&
      !preuploaded.file_path.includes('..')
        ? preuploaded.file_path
        : null;
    const externalMediaUrl =
      typeof metadata?.media_url === 'string' && /^https?:\/\//i.test(metadata.media_url)
        ? metadata.media_url.trim()
        : null;

    if (!uploadedFile && !preuploadedPath && !externalMediaUrl && !messageText) {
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

    // 24-Hour WhatsApp Service Window Check (opens strictly on customer inbound messages)
    const windowState = await getConversationWindowDetails(conversation.id);
    const window = windowState.details;

    if (messageType !== 'template' && !window.can_send_freeform) {
      return NextResponse.json(
        {
          message:
            'WhatsApp 24-Hour Service Window is closed. Wait for the customer to reply or send an approved WhatsApp Template.',
          code: 'WINDOW_EXPIRED',
          window,
        },
        { status: 422 }
      );
    }

    let attachmentData: {
      file_name: string;
      file_path: string;
      file_type: string;
      file_size: number;
    } | null = null;
    let mediaWarning: string | null = null;
    let mediaNotice: string | null = null;
    let resolvedExternalMediaUrl: string | null = externalMediaUrl;

    if (uploadedFile && uploadedFile.size > 0) {
      try {
        const processed = await processAndSaveUploadedMedia({
          file: uploadedFile,
          tenantId: user.tenant_id,
          folder: 'attachments',
          expectedType: expectedUploadType,
          allowAudio: true,
        });
        messageType = processed.media_type.toLowerCase();
        attachmentData = {
          file_name: processed.file_name,
          file_path: processed.file_path,
          file_type: processed.file_type,
          file_size: processed.file_size,
        };
        mediaWarning = processed.warning;
        mediaNotice = processed.notice;
      } catch (uploadErr: any) {
        if (uploadErr instanceof MediaUploadValidationError) {
          return NextResponse.json({ message: uploadErr.message }, { status: uploadErr.status });
        }
        throw uploadErr;
      }
    } else if (preuploadedPath) {
      const mType = String(preuploaded?.media_type || messageType || 'document').toUpperCase();
      messageType =
        mType === 'IMAGE'
          ? 'image'
          : mType === 'VIDEO'
            ? 'video'
            : mType === 'AUDIO'
              ? 'audio'
              : 'document';
      attachmentData = {
        file_name: String(preuploaded?.file_name || 'attachment'),
        file_path: preuploadedPath,
        file_type: String(preuploaded?.file_type || 'application/octet-stream'),
        file_size: Number(preuploaded?.file_size || 0),
      };
      mediaWarning = preuploaded?.warning || null;
      mediaNotice = preuploaded?.notice || null;
    } else if (resolvedExternalMediaUrl && messageType !== 'template') {
      if (!['image', 'video', 'audio', 'document'].includes(messageType)) {
        messageType = 'document';
      }
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const metaPayload: Record<string, any> = {
      ...(metadata || {}),
      ...(attachmentData
        ? {
            attachment_url: attachmentData.file_path,
            file_name: attachmentData.file_name,
            file_size: attachmentData.file_size,
            mime_type: attachmentData.file_type,
          }
        : resolvedExternalMediaUrl
          ? {
              attachment_url: resolvedExternalMediaUrl,
              file_name: metadata?.file_name || resolvedExternalMediaUrl.split('/').pop()?.split('?')[0] || 'attachment',
              mime_type:
                messageType === 'image'
                  ? 'image/jpeg'
                  : messageType === 'video'
                    ? 'video/mp4'
                    : 'application/pdf',
            }
          : {}),
    };
    delete metaPayload.preuploaded_media;

    const finalMessageText = messageText || attachmentData?.file_name || '';

    // Resolve template header media via Meta Media API (handles IMAGE/VIDEO/DOCUMENT uploads & URLs cleanly)
    let resolvedTemplateComponents = messageType === 'template' ? metadata?.components : undefined;
    if (messageType === 'template' && metadata?.media_header?.type) {
      const resolvedHeader = await resolveTemplateMediaHeaderParam({
        tenantId: user.tenant_id,
        headerType: metadata.media_header.type,
        mediaHeader: metadata.media_header,
        fallbackBaseUrl: getRequestBaseUrl(request),
      });

      if (resolvedHeader.headerParam) {
        const existingComponents = Array.isArray(resolvedTemplateComponents)
          ? resolvedTemplateComponents.filter(
              (c: any) => String(c?.type || '').toLowerCase() !== 'header'
            )
          : [];
        resolvedTemplateComponents = [
          { type: 'header', parameters: [resolvedHeader.headerParam] },
          ...existingComponents,
        ];
        metaPayload.components = resolvedTemplateComponents;
      }

      if (resolvedHeader.attachmentMeta) {
        metaPayload.attachment_url = resolvedHeader.attachmentMeta.attachment_url;
        metaPayload.file_name = resolvedHeader.attachmentMeta.file_name;
        metaPayload.file_size = resolvedHeader.attachmentMeta.file_size;
        metaPayload.mime_type = resolvedHeader.attachmentMeta.mime_type;

        if (resolvedHeader.attachmentMeta.is_local_file) {
          attachmentData = {
            file_name: resolvedHeader.attachmentMeta.file_name,
            file_path: resolvedHeader.attachmentMeta.attachment_url,
            file_type: resolvedHeader.attachmentMeta.mime_type || 'application/octet-stream',
            file_size: Number(resolvedHeader.attachmentMeta.file_size || 0),
          };
        }
      }
    }

    // Dispatch directly to Meta WhatsApp Cloud API
    let metaMessageId: string | null = null;
    let msgStatus: string = 'sent';

    if (conversation.contact_phone) {
      const isTemplate = messageType === 'template';
      const scopedUser = isDepartmentScopedUser(user);
      let templateName = isTemplate ? metadata?.template_name : undefined;
      let templateLanguage = isTemplate ? (metadata?.template_language || 'en_US') : undefined;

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

      let resolvedMediaId: string | undefined;
      let resolvedMediaUrl: string | undefined = resolvedExternalMediaUrl || undefined;
      if (!isTemplate && attachmentData?.file_path) {
        const metaUpload = await uploadMediaToMeta({
          tenantId: user.tenant_id,
          localFilePath: attachmentData.file_path,
          mimeType: attachmentData.file_type,
          fileName: attachmentData.file_name,
        });
        if (metaUpload.success && metaUpload.mediaId) {
          resolvedMediaId = metaUpload.mediaId;
        } else {
          try {
            resolvedMediaUrl = await resolvePublicMediaUrl(
              attachmentData.file_path,
              getRequestBaseUrl(request)
            );
          } catch {
            return NextResponse.json(
              {
                message: `Meta API Error: ${metaUpload.error || 'Failed to upload media to WhatsApp Cloud API.'}`,
                code: 'META_MEDIA_UPLOAD_FAILED',
              },
              { status: 422 }
            );
          }
        }
      }

      let templateComponents: MetaTemplateSendComponent[] | undefined =
        isTemplate && Array.isArray(resolvedTemplateComponents)
          ? resolvedTemplateComponents
          : undefined;

      if (isTemplate && templateName) {
        const templateRow = await queryOne<{ header: unknown; buttons: unknown }>(
          'SELECT header, buttons FROM templates WHERE tenant_id = ? AND name = ? LIMIT 1',
          [user.tenant_id, templateName]
        );
        if (templateRow) {
          const merged = mergeMissingTemplateComponents({
            existingComponents: templateComponents || [],
            templateHeader: parseJson<WhatsAppTemplateHeader | null>(templateRow.header, null),
            templateButtons: parseJson<WhatsAppTemplateButton[] | null>(templateRow.buttons, null),
            fallbackHeaderTextValue: conversation.contact_name || 'Customer',
          });
          if (merged.length > 0) {
            templateComponents = merged;
            metaPayload.components = merged;
          }
        }
      }

      const metaResult = await sendMetaWhatsAppMessage({
        tenantId: user.tenant_id,
        toPhone: conversation.contact_phone,
        messageType: messageType as any,
        text: finalMessageText,
        templateName,
        templateLanguage,
        components: templateComponents,
        skipTemplateFallback: scopedUser,
        mediaId: resolvedMediaId,
        mediaUrl: resolvedMediaUrl,
        fileName: attachmentData?.file_name || metadata?.file_name,
      });

      if (metaResult.success && metaResult.metaMessageId) {
        metaMessageId = metaResult.metaMessageId;
        msgStatus = 'sent';
      } else if (!metaResult.success) {
        console.warn('Meta delivery warning:', metaResult.error);
        const resolvedErr =
          metaResult.errorInfo ||
          resolveWhatsAppError({
            code: metaResult.errorCode,
            subcode: metaResult.errorSubcode,
            message: metaResult.error,
          });

        // If Meta blocked due to 24-hr window
        if (resolvedErr.code === 131047 || resolvedErr.category === 'window_closed') {
          return NextResponse.json(
            {
              message: 'WhatsApp 24-Hour Service Window is closed. Please send an approved WhatsApp Template to re-open the conversation.',
              code: 'WINDOW_EXPIRED',
              window,
              meta_error: resolvedErr,
            },
            { status: 422 }
          );
        }
        // If recipient not registered in Meta developer test list
        if (resolvedErr.code === 131030) {
          return NextResponse.json(
            {
              message: `${resolvedErr.explanation} (#131030 — ${conversation.contact_phone})`,
              code: 'META_RECIPIENT_NOT_ALLOWED',
              meta_error: resolvedErr,
            },
            { status: 422 }
          );
        }
        if (resolvedErr.isNonWhatsApp) {
          const codeLabel = resolvedErr.code ? ` (#${resolvedErr.code})` : '';
          return NextResponse.json(
            {
              message: `${resolvedErr.explanation}${codeLabel}`,
              code: 'META_NOT_WHATSAPP_USER',
              meta_error: resolvedErr,
            },
            { status: 422 }
          );
        }
        return NextResponse.json(
          {
            message: resolvedErr.code
              ? `${resolvedErr.title} (#${resolvedErr.code}): ${resolvedErr.explanation}`
              : resolvedErr.explanation,
            code: 'META_API_ERROR',
            meta_error: resolvedErr,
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

    // Outbound messages (templates or agent replies) must NOT open or extend the 24-hour customer service window.
    await execute(
      'UPDATE conversations SET last_message_at = ?, window_expires_at = ?, updated_at = ? WHERE id = ?',
      [nowStr, windowState.expiresAt, nowStr, conversation.id]
    );

    const updatedWindowDetails = windowState.details;

    if (msgStatus !== 'failed') {
      const outboundPreview =
        finalMessageText ||
        (messageType === 'template'
          ? `Template: ${metadata?.template_name || 'WhatsApp Template'}`
          : `[${messageType}]`);

      await Promise.race([
        notifyOutboundWhatsAppPush({
          tenantId: user.tenant_id,
          conversationId: Number(conversation.id),
          messageId: Number(messageId),
          assignedUserId: conversation.assigned_user_id ? Number(conversation.assigned_user_id) : null,
          senderUserId: Number(user.id),
          senderName: user.name,
          contactName: conversation.contact_name || conversation.contact_phone || 'Customer',
          messageType,
          messagePreview: outboundPreview,
        }).catch((pushErr) => {
          console.warn('Outbound Web Push dispatch warning:', pushErr);
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);
    }

    return NextResponse.json(
      {
        message: 'Message sent successfully',
        media_warning: mediaWarning,
        media_notice: mediaNotice,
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
          window_expires_at: toIsoString(windowState.expiresAt),
          whatsapp_window: updatedWindowDetails,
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
