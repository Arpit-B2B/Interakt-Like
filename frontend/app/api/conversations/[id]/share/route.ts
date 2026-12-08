import { NextResponse } from 'next/server';
import { requireAuth, authorizeConversationRouting } from '@/lib/server/auth';
import { query, queryOne, execute } from '@/lib/server/db';
import { toUtcSqlDatetime } from '@/lib/timezone';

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
    const body = await request.json();
    const { user_ids } = body;

    if (!Array.isArray(user_ids) || user_ids.length === 0) {
      return NextResponse.json({ errors: { user_ids: ['User IDs array is required.'] } }, { status: 422 });
    }

    const conversation = await queryOne<any>(
      'SELECT * FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const cleanTargetIds = user_ids.map(Number).filter((id: number) => Number.isInteger(id) && id > 0);
    const routingCheck = await authorizeConversationRouting({
      user,
      conversation,
      targetUserIds: cleanTargetIds,
      allowNullTarget: false,
      allowSelfShare: true,
    });
    if (!routingCheck.allowed) {
      return NextResponse.json(
        { message: routingCheck.error || 'You do not have permission to tag agents on this conversation.' },
        { status: routingCheck.status || 403 }
      );
    }

    const validUsers =
      cleanTargetIds.length > 0
        ? await query<any>(
            `SELECT id FROM users WHERE tenant_id = ? AND id IN (${cleanTargetIds.map(() => '?').join(',')})`,
            [user.tenant_id, ...cleanTargetIds]
          )
        : [];

    const now = toUtcSqlDatetime();

    for (const u of validUsers) {
      const exists = await queryOne(
        'SELECT id FROM conversation_user WHERE conversation_id = ? AND user_id = ?',
        [conversation.id, u.id]
      );
      if (!exists) {
        await execute(
          `INSERT INTO conversation_user (tenant_id, conversation_id, user_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
          [user.tenant_id, conversation.id, u.id, now, now]
        );
      }
    }

    const sharedUsers = await query<any>(
      `SELECT u.id, u.name, u.email, u.avatar
       FROM conversation_user cu
       JOIN users u ON cu.user_id = u.id
       WHERE cu.conversation_id = ?`,
      [conversation.id]
    );

    return NextResponse.json({
      message: 'Agents tagged and shared on conversation',
      shared_users: sharedUsers,
    });
  } catch (error: any) {
    console.error('Share conversation error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
