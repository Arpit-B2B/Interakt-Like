import { NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';

export async function POST(request: Request) {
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
    const body = await request.json();
    const { pipeline_id, stage_id, contact_id, title, value, currency, user_id, expected_close_date } = body;

    if (!pipeline_id || !stage_id || !contact_id || !title || value === undefined) {
      return NextResponse.json(
        { errors: { title: ['Pipeline, stage, contact, title, and value are required.'] } },
        { status: 422 }
      );
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const res = await execute(
      `INSERT INTO deals (tenant_id, pipeline_id, stage_id, contact_id, user_id, title, value, currency, status, expected_close_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      [
        user.tenant_id,
        pipeline_id,
        stage_id,
        contact_id,
        user_id ?? user.id,
        title,
        Number(value),
        currency || 'INR',
        expected_close_date ?? null,
        nowStr,
        nowStr,
      ]
    );

    const dealId = res.insertId;

    const deal = await queryOne<any>(
      `SELECT d.*, 
              s.name as stage_name, s.color as stage_color,
              c.name as contact_name, c.phone as contact_phone,
              u.name as user_name
       FROM deals d
       JOIN pipeline_stages s ON d.stage_id = s.id
       JOIN contacts c ON d.contact_id = c.id
       LEFT JOIN users u ON d.user_id = u.id
       WHERE d.id = ?`,
      [dealId]
    );

    return NextResponse.json(
      {
        message: 'Deal created successfully',
        data: {
          ...deal,
          value: Number(deal.value),
          created_at: toIsoString(deal.created_at),
          stage: { id: deal.stage_id, name: deal.stage_name, color: deal.stage_color },
          contact: { id: deal.contact_id, name: deal.contact_name, phone: deal.contact_phone },
          user: deal.user_id ? { id: deal.user_id, name: deal.user_name } : null,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create deal error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
