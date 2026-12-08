import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { queryOne } from '@/lib/server/db';
import {
  ensurePushSubscriptionsTable,
  getVapidConfig,
  hasPushSubscriptionForUser,
} from '@/lib/server/push';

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

    const url = new URL(request.url);
    const endpointHash = url.searchParams.get('endpoint_hash')?.trim() || '';
    const currentDeviceRegistered = endpointHash
      ? await hasPushSubscriptionForUser({
          tenantId: user.tenant_id,
          userId: user.id,
          endpointHash,
        })
      : null;

    const supported = vapid.configured && vapid.valid;

    return NextResponse.json({
      supported,
      publicKey: supported ? vapid.publicKey : null,
      subscribedDevices: Number(countRow?.total || 0),
      currentDeviceRegistered,
      error: !supported ? vapid.error || null : null,
    });
  } catch (error: unknown) {
    console.error('Get VAPID key error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
