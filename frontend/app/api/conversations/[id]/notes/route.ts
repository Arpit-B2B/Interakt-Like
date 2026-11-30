import { NextResponse } from 'next/server';
import { requireAuth, userCanAccessConversation } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';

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
    const { message } = body;

    if (!message) {
      return NextResponse.json({ errors: { message: ['Message is required.'] } }, { status: 422 });
    }

    const conversation = await queryOne<any>(
      'SELECT * FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const canAccess = await userCanAccessConversation(user, conversation);
    if (!canAccess) {
      return NextResponse.json({ message: 'Unauthorized conversation access.' }, { status: 403 });
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const res = await execute(
      `INSERT INTO messages (tenant_id, conversation_id, sender_id, direction, message_type, message, status, is_internal_note, created_at, updated_at)
       VALUES (?, ?, ?, 'outbound', 'note', ?, 'sent', 1, ?, ?)`,
      [user.tenant_id, conversation.id, user.id, message, nowStr, nowStr]
    );

    return NextResponse.json(
      {
        message: 'Internal note created',
        data: {
          id: res.insertId,
          tenant_id: user.tenant_id,
          conversation_id: conversation.id,
          sender_id: user.id,
          direction: 'outbound',
          message_type: 'note',
          message,
          status: 'sent',
          is_internal_note: true,
          created_at: toIsoString(nowStr),
          sender: {
            id: user.id,
            name: user.name,
            avatar: user.avatar,
          },
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Send note error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
