import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { queryOne } from '@/lib/server/db';
import { ensurePushSubscriptionsTable, getVapidConfig } from '@/lib/server/push';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const vapid = getVapidConfig();

    await ensurePushSubscriptionsTable();
    const countRow = await queryOne<{ total: number }>(
      'SELECT COUNT(*) as total FROM push_subscriptions WHERE tenant_id = ? AND user_id = ?',
      [user.tenant_id, user.id]
    );

    return NextResponse.json({
      supported: vapid.configured,
      publicKey: vapid.configured ? vapid.publicKey : null,
      subscribedDevices: Number(countRow?.total || 0),
    });
  } catch (error: unknown) {
    console.error('Get VAPID key error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
