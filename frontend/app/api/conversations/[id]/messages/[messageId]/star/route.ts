import { NextResponse } from 'next/server';
import { requireAuth, userCanAccessConversation } from '@/lib/server/auth';
import { queryOne, execute, parseJson, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function POST(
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

    const meta: any = parseJson(message.metadata, {});
    if (meta.is_deleted) {
      return NextResponse.json(
        { message: 'Deleted messages cannot be starred.' },
        { status: 422 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const nextStarred =
      typeof body?.starred === 'boolean' ? body.starred : !Boolean(meta.is_starred);

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

    if (nextStarred) {
      meta.is_starred = true;
      meta.starred_at = now;
      meta.starred_by = user.name;
      meta.starred_by_id = user.id;
    } else {
      delete meta.is_starred;
      delete meta.starred_at;
      delete meta.starred_by;
      delete meta.starred_by_id;
    }

    await execute(
      'UPDATE messages SET metadata = ?, updated_at = ? WHERE id = ?',
      [JSON.stringify(meta), now, message.id]
    );

    return NextResponse.json({
      success: true,
      is_starred: nextStarred,
      data: {
        id: message.id,
        conversation_id: message.conversation_id,
        is_starred: nextStarred,
        starred_at: nextStarred ? toIsoString(now) : null,
        starred_by: nextStarred ? user.name : null,
      },
    });
  } catch (err: any) {
    console.error('Star message error:', err);
    return NextResponse.json({ message: err.message || 'Server error' }, { status: 500 });
  }
}
