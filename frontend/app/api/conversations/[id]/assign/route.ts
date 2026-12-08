import { NextResponse } from 'next/server';
import { requireAuth, authorizeConversationRouting } from '@/lib/server/auth';
import { queryOne, execute } from '@/lib/server/db';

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
    const { assigned_user_id } = body;

    const conversation = await queryOne<any>(
      'SELECT * FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const parsedTargetId =
      assigned_user_id === null || assigned_user_id === undefined || assigned_user_id === ''
        ? null
        : Number(assigned_user_id);

    const routingCheck = await authorizeConversationRouting({
      user,
      conversation,
      targetUserIds: [parsedTargetId],
      allowNullTarget: false,
      allowSelfShare: false,
    });
    if (!routingCheck.allowed) {
      return NextResponse.json(
        { message: routingCheck.error || 'Access forbidden.' },
        { status: routingCheck.status || 403 }
      );
    }

    let assignedUser = null;
    if (parsedTargetId) {
      assignedUser = await queryOne<any>(
        `SELECT u.id, u.name, u.email, u.role, u.avatar, tm.id as tm_id, tm.name as tm_name
         FROM users u
         LEFT JOIN teams tm ON u.team_id = tm.id
         WHERE u.id = ? AND u.tenant_id = ?`,
        [parsedTargetId, user.tenant_id]
      );

      if (!assignedUser) {
        return NextResponse.json({ message: 'Target assigned user not found.' }, { status: 404 });
      }
    }

    await execute(
      'UPDATE conversations SET assigned_user_id = ? WHERE id = ?',
      [parsedTargetId ?? null, conversation.id]
    );

    return NextResponse.json({
      message: assignedUser
        ? `Conversation assigned to ${assignedUser.name}`
        : 'Conversation unassigned and moved to Admin Queue',
      assigned_user: assignedUser
        ? {
            id: assignedUser.id,
            name: assignedUser.name,
            email: assignedUser.email,
            role: assignedUser.role,
            avatar: assignedUser.avatar,
            team: assignedUser.tm_id
              ? { id: assignedUser.tm_id, name: assignedUser.tm_name }
              : null,
          }
        : null,
    });
  } catch (error: any) {
    console.error('Assign conversation error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
