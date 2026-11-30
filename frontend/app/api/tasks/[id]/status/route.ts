import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';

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
    const taskId = Number(params.id);
    const body = await request.json();
    const { status } = body;

    if (!['pending', 'completed', 'cancelled'].includes(status)) {
      return NextResponse.json(
        { errors: { status: ['Status must be pending, completed, or cancelled.'] } },
        { status: 422 }
      );
    }

    const task = await queryOne<any>(
      'SELECT * FROM tasks WHERE id = ? AND tenant_id = ?',
      [taskId, user.tenant_id]
    );

    if (!task) {
      return NextResponse.json({ message: 'Task not found.' }, { status: 404 });
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?', [
      status,
      nowStr,
      task.id,
    ]);

    const updated = await queryOne<any>('SELECT * FROM tasks WHERE id = ?', [task.id]);

    return NextResponse.json({
      message: 'Task updated',
      data: {
        ...updated,
        due_date: toIsoString(updated.due_date),
        created_at: toIsoString(updated.created_at),
      },
    });
  } catch (error: any) {
    console.error('Update task status error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
