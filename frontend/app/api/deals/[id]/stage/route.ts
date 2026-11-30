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
    const dealId = Number(params.id);
    const body = await request.json();
    const { stage_id, status } = body;

    if (!stage_id) {
      return NextResponse.json({ errors: { stage_id: ['Stage ID is required.'] } }, { status: 422 });
    }

    const deal = await queryOne<any>(
      'SELECT * FROM deals WHERE id = ? AND tenant_id = ?',
      [dealId, user.tenant_id]
    );

    if (!deal) {
      return NextResponse.json({ message: 'Deal not found.' }, { status: 404 });
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute(
      'UPDATE deals SET stage_id = ?, status = COALESCE(?, status), updated_at = ? WHERE id = ?',
      [stage_id, status ?? null, nowStr, deal.id]
    );

    const updated = await queryOne<any>(
      `SELECT d.*, 
              s.name as stage_name, s.color as stage_color,
              c.name as contact_name, c.phone as contact_phone,
              u.name as user_name
       FROM deals d
       JOIN pipeline_stages s ON d.stage_id = s.id
       JOIN contacts c ON d.contact_id = c.id
       LEFT JOIN users u ON d.user_id = u.id
       WHERE d.id = ?`,
      [deal.id]
    );

    return NextResponse.json({
      message: 'Deal stage updated',
      data: {
        ...updated,
        value: Number(updated.value),
        created_at: toIsoString(updated.created_at),
        stage: { id: updated.stage_id, name: updated.stage_name, color: updated.stage_color },
        contact: { id: updated.contact_id, name: updated.contact_name, phone: updated.contact_phone },
        user: updated.user_id ? { id: updated.user_id, name: updated.user_name } : null,
      },
    });
  } catch (error: any) {
    console.error('Update deal stage error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
