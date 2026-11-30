import { NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/server/auth';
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
    if (!hasPermission(user, 'manage_deals')) {
      return NextResponse.json(
        { message: 'Forbidden: You do not have permission to manage deals.' },
        { status: 403 }
      );
    }
    if (!hasPermission(user, 'manage_deals')) {
      return NextResponse.json(
        { message: 'Forbidden: You do not have permission to manage deals.' },
        { status: 403 }
      );
    }
    const dealId = Number(params.id);
    const body = await request.json();

    const deal = await queryOne<any>(
      'SELECT * FROM deals WHERE id = ? AND tenant_id = ?',
      [dealId, user.tenant_id]
    );

    if (!deal) {
      return NextResponse.json({ message: 'Deal not found.' }, { status: 404 });
    }

    const { title, value, status, user_id, expected_close_date, lost_reason } = body;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute(
      `UPDATE deals
       SET title = COALESCE(?, title),
           value = COALESCE(?, value),
           status = COALESCE(?, status),
           user_id = ?,
           expected_close_date = ?,
           lost_reason = ?,
           updated_at = ?
       WHERE id = ?`,
      [
        title ?? null,
        value !== undefined ? Number(value) : null,
        status ?? null,
        user_id ?? deal.user_id,
        expected_close_date ?? deal.expected_close_date,
        lost_reason ?? deal.lost_reason,
        nowStr,
        deal.id,
      ]
    );

    const updated = await queryOne<any>('SELECT * FROM deals WHERE id = ?', [deal.id]);

    return NextResponse.json({
      message: 'Deal updated',
      data: {
        ...updated,
        value: Number(updated.value),
        created_at: toIsoString(updated.created_at),
      },
    });
  } catch (error: any) {
    console.error('Update deal error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!hasPermission(user, 'manage_deals')) {
      return NextResponse.json(
        { message: 'Forbidden: You do not have permission to manage deals.' },
        { status: 403 }
      );
    }
    const dealId = Number(params.id);

    const deal = await queryOne<any>(
      'SELECT id FROM deals WHERE id = ? AND tenant_id = ?',
      [dealId, user.tenant_id]
    );

    if (!deal) {
      return NextResponse.json({ message: 'Deal not found.' }, { status: 404 });
    }

    await execute('DELETE FROM deals WHERE id = ?', [deal.id]);

    return NextResponse.json({ message: 'Deal deleted' });
  } catch (error: any) {
    console.error('Delete deal error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
