import { NextResponse } from 'next/server';
import { requireAuth, userCanAccessConversation } from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';
import { APP_TIMEZONE, formatIsoInTimeZone, toUtcSqlDatetime } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

export async function PUT(
  request: Request,
  { params }: { params: { id: string; messageId: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const conversationId = Number(params.id);
    const messageId = Number(params.messageId);

    const conversation = await queryOne<any>(
      'SELECT id, tenant_id, assigned_user_id FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const canAccess = await userCanAccessConversation(user, conversation);
    if (!canAccess) {
      return NextResponse.json({ message: 'Unauthorized.' }, { status: 403 });
    }

    const message = await queryOne<any>(
      'SELECT * FROM messages WHERE id = ? AND conversation_id = ? AND tenant_id = ? LIMIT 1',
      [messageId, conversationId, user.tenant_id]
    );

    if (!message) {
      return NextResponse.json({ message: 'Message not found.' }, { status: 404 });
    }

    const body = await request.json();
    const newText = (body.message || '').trim();

    if (!newText) {
      return NextResponse.json({ message: 'Message cannot be empty.' }, { status: 422 });
    }

    const now = toUtcSqlDatetime();
    const meta: any = parseJson(message.metadata, {});
    meta.is_edited = true;
    meta.edited_at = formatIsoInTimeZone(new Date(), APP_TIMEZONE) || now;
    meta.original_message = meta.original_message || message.message;

    await execute(
      'UPDATE messages SET message = ?, metadata = ?, updated_at = ? WHERE id = ?',
      [newText, JSON.stringify(meta), now, message.id]
    );

    const updated = await queryOne<any>(
      `SELECT m.*, u.id as u_id, u.name as u_name, u.avatar as u_avatar
       FROM messages m
       LEFT JOIN users u ON m.sender_id = u.id
       WHERE m.id = ?`,
      [message.id]
    );

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        tenant_id: updated.tenant_id,
        conversation_id: updated.conversation_id,
        sender_id: updated.sender_id,
        direction: updated.direction,
        message_type: updated.message_type,
        message: updated.message,
        status: updated.status,
        meta_message_id: updated.meta_message_id,
        is_internal_note: Boolean(updated.is_internal_note),
        metadata: parseJson(updated.metadata, null),
        created_at: toIsoString(updated.created_at),
        sender: updated.u_id
          ? {
              id: updated.u_id,
              name: updated.u_name,
              avatar: updated.u_avatar,
            }
          : null,
      },
    });
  } catch (err: any) {
    console.error('Edit message error:', err);
    return NextResponse.json({ message: err.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string; messageId: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const conversationId = Number(params.id);
    const messageId = Number(params.messageId);

    const conversation = await queryOne<any>(
      'SELECT id, tenant_id, assigned_user_id FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const canAccess = await userCanAccessConversation(user, conversation);
    if (!canAccess) {
      return NextResponse.json({ message: 'Unauthorized.' }, { status: 403 });
    }

    const message = await queryOne<any>(
      'SELECT * FROM messages WHERE id = ? AND conversation_id = ? AND tenant_id = ? LIMIT 1',
      [messageId, conversationId, user.tenant_id]
    );

    if (!message) {
      return NextResponse.json({ message: 'Message not found.' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const scope = body?.scope === 'me' ? 'me' : 'everyone';

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const meta: any = parseJson(message.metadata, {});

    if (scope === 'me') {
      const deletedForUsers: number[] = Array.isArray(meta.deleted_for_users)
        ? meta.deleted_for_users
        : [];
      if (!deletedForUsers.includes(user.id)) {
        deletedForUsers.push(user.id);
      }
      meta.deleted_for_users = deletedForUsers;

      await execute(
        'UPDATE messages SET metadata = ?, updated_at = ? WHERE id = ?',
        [JSON.stringify(meta), now, message.id]
      );

      return NextResponse.json({
        success: true,
        scope: 'me',
        message: 'Message deleted for you.',
        data: {
          id: message.id,
          deleted_for_me: true,
        },
      });
    }

    meta.is_deleted = true;
    meta.deleted_scope = 'everyone';
    meta.deleted_at = now;
    meta.deleted_by = user.name;
    meta.deleted_by_id = user.id;
    delete meta.attachment_url;
    delete meta.file_name;
    delete meta.original_message;

    await execute(
      'UPDATE messages SET message = ?, metadata = ?, updated_at = ? WHERE id = ?',
      ['🚫 This message was deleted', JSON.stringify(meta), now, message.id]
    );

    return NextResponse.json({
      success: true,
      scope: 'everyone',
      message: 'Message deleted for everyone in workspace.',
      data: {
        id: message.id,
        is_deleted: true,
        deleted_scope: 'everyone',
      },
    });
  } catch (err: any) {
    console.error('Delete message error:', err);
    return NextResponse.json({ message: err.message || 'Server error' }, { status: 500 });
  }
}
