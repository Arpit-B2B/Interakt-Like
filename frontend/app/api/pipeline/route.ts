import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { query, queryOne, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;

    let pipeline = await queryOne<any>(
      'SELECT * FROM pipelines WHERE tenant_id = ? AND is_default = 1 LIMIT 1',
      [user.tenant_id]
    );

    if (!pipeline) {
      pipeline = await queryOne<any>(
        'SELECT * FROM pipelines WHERE tenant_id = ? LIMIT 1',
        [user.tenant_id]
      );
    }

    if (!pipeline) {
      return NextResponse.json({ id: 0, name: 'Default Pipeline', stages: [] });
    }

    const stages = await query<any>(
      'SELECT * FROM pipeline_stages WHERE pipeline_id = ? ORDER BY `order` ASC',
      [pipeline.id]
    );

    const stageIds = stages.map((s) => s.id);
    let dealsByStage: Record<number, any[]> = {};

    if (stageIds.length > 0) {
      const deals = await query<any>(
        `SELECT d.*, 
                c.id as c_id, c.name as c_name, c.phone as c_phone, c.company as c_company,
                u.id as u_id, u.name as u_name
         FROM deals d
         LEFT JOIN contacts c ON d.contact_id = c.id
         LEFT JOIN users u ON d.user_id = u.id
         WHERE d.stage_id IN (${stageIds.map(() => '?').join(',')}) AND d.tenant_id = ?
         ORDER BY d.created_at DESC`,
        [...stageIds, user.tenant_id]
      );

      for (const deal of deals) {
        if (!dealsByStage[deal.stage_id]) dealsByStage[deal.stage_id] = [];
        dealsByStage[deal.stage_id].push({
          id: deal.id,
          pipeline_id: deal.pipeline_id,
          stage_id: deal.stage_id,
          contact_id: deal.contact_id,
          user_id: deal.user_id,
          title: deal.title,
          value: Number(deal.value),
          currency: deal.currency,
          status: deal.status,
          expected_close_date: deal.expected_close_date,
          lost_reason: deal.lost_reason,
          created_at: toIsoString(deal.created_at),
          contact: deal.c_id
            ? {
                id: deal.c_id,
                name: deal.c_name,
                phone: deal.c_phone,
                company: deal.c_company,
              }
            : null,
          user: deal.u_id ? { id: deal.u_id, name: deal.u_name } : null,
        });
      }
    }

    return NextResponse.json({
      id: pipeline.id,
      name: pipeline.name,
      is_default: Boolean(pipeline.is_default),
      stages: stages.map((st) => ({
        id: st.id,
        name: st.name,
        order: st.order,
        color: st.color,
        deals: dealsByStage[st.id] || [],
      })),
    });
  } catch (error: any) {
    console.error('Pipeline index error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
