import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireRole(request, ['tenant_admin']);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const { plan_id, billing_cycle } = body;

    if (!plan_id || !billing_cycle || !['monthly', 'yearly'].includes(billing_cycle)) {
      return NextResponse.json(
        { errors: { plan_id: ['Valid plan_id and billing_cycle (monthly or yearly) are required.'] } },
        { status: 422 }
      );
    }

    const plan = await queryOne<any>('SELECT * FROM plans WHERE id = ?', [plan_id]);
    if (!plan) {
      return NextResponse.json({ message: 'Plan not found.' }, { status: 404 });
    }

    const now = new Date();
    const nowStr = now.toISOString().slice(0, 19).replace('T', ' ');

    const endsAt = new Date(now);
    if (billing_cycle === 'yearly') {
      endsAt.setFullYear(endsAt.getFullYear() + 1);
    } else {
      endsAt.setMonth(endsAt.getMonth() + 1);
    }
    const endsAtStr = endsAt.toISOString().slice(0, 19).replace('T', ' ');

    const existingSub = await queryOne<any>(
      'SELECT id FROM subscriptions WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    let subId: number;

    if (existingSub) {
      await execute(
        `UPDATE subscriptions
         SET plan_id = ?, status = 'active', billing_cycle = ?, starts_at = ?, ends_at = ?, updated_at = ?
         WHERE id = ?`,
        [plan.id, billing_cycle, nowStr, endsAtStr, nowStr, existingSub.id]
      );
      subId = existingSub.id;
    } else {
      const res = await execute(
        `INSERT INTO subscriptions (tenant_id, plan_id, status, billing_cycle, starts_at, ends_at, created_at, updated_at)
         VALUES (?, ?, 'active', ?, ?, ?, ?, ?)`,
        [user.tenant_id, plan.id, billing_cycle, nowStr, endsAtStr, nowStr, nowStr]
      );
      subId = res.insertId;
    }

    const updated = await queryOne<any>('SELECT * FROM subscriptions WHERE id = ?', [subId]);

    return NextResponse.json({
      message: `Successfully switched to ${plan.name} (${billing_cycle})`,
      subscription: {
        ...updated,
        starts_at: toIsoString(updated.starts_at),
        ends_at: toIsoString(updated.ends_at),
      },
      plan: {
        id: plan.id,
        name: plan.name,
        slug: plan.slug,
        price: Number(billing_cycle === 'yearly' ? plan.price_yearly : plan.price),
        billing_cycle,
      },
    });
  } catch (error: any) {
    console.error('Subscription switch error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
