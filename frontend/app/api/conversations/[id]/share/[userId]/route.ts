import { NextResponse } from 'next/server';
import { requireAuth, canAssignChats } from '@/lib/server/auth';
import { query, queryOne, execute } from '@/lib/server/db';

export async function DELETE(
  request: Request,
  { params }: { params: { id: string; userId: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const conversationId = Number(params.id);
    const targetUserId = Number(params.userId);

    const conversation = await queryOne<any>(
      'SELECT * FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    // Role-based tag removal security
    if (conversation.assigned_user_id === null) {
      if (!canAssignChats(user)) {
        return NextResponse.json(
          { message: 'Only System Admin or authorized managers can remove tags from unassigned chats.' },
          { status: 403 }
        );
      }
    } else if (conversation.assigned_user_id !== user.id && !canAssignChats(user)) {
      return NextResponse.json(
        { message: 'You do not have permission to remove tags from this conversation.' },
        { status: 403 }
      );
    }

    await execute(
      'DELETE FROM conversation_user WHERE conversation_id = ? AND user_id = ?',
      [conversation.id, targetUserId]
    );

    const sharedUsers = await query<any>(
      `SELECT u.id, u.name, u.email, u.avatar
       FROM conversation_user cu
       JOIN users u ON cu.user_id = u.id
       WHERE cu.conversation_id = ?`,
      [conversation.id]
    );

    return NextResponse.json({
      message: 'Agent unshared from conversation',
      shared_users: sharedUsers,
    });
  } catch (error: any) {
    console.error('Unshare conversation error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
