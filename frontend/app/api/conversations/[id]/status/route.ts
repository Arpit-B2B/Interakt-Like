import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { queryOne, execute } from '@/lib/server/db';

export async function PUT(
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
    const { status } = body;

    if (!['open', 'pending', 'closed', 'snoozed'].includes(status)) {
      return NextResponse.json(
        { errors: { status: ['Status must be one of: open, pending, closed, snoozed.'] } },
        { status: 422 }
      );
    }

    const conversation = await queryOne<any>(
      'SELECT * FROM conversations WHERE id = ? AND tenant_id = ?',
      [conversationId, user.tenant_id]
    );

    if (!conversation) {
      return NextResponse.json({ message: 'Conversation not found.' }, { status: 404 });
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await execute('UPDATE conversations SET status = ?, updated_at = ? WHERE id = ?', [
      status,
      now,
      conversation.id,
    ]);

    return NextResponse.json({
      message: 'Status updated successfully',
      status,
    });
  } catch (error: any) {
    console.error('Update status error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
