import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import {
  formatPushDeliveryErrors,
  getVapidConfig,
  sendPushToUser,
} from '@/lib/server/push';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user, tenant } = authOrResponse;
    const vapid = getVapidConfig();
    if (!vapid.configured || !vapid.valid) {
      return NextResponse.json(
        {
          message:
            vapid.error || 'Web Push VAPID keys are not configured properly on the server.',
        },
        { status: 503 }
      );
    }

    const result = await sendPushToUser({
      tenantId: user.tenant_id,
      userId: user.id,
      payload: {
        title: `${tenant?.name || 'B Chat'} Test Alert`,
        body: `Push notifications are active for ${user.name}!`,
        url: '/inbox',
        tag: `bchat-test-${user.id}-${Date.now()}`,
        icon: '/icons/icon-192x192.png',
        eventType: 'test',
      },
    });

    if (result.subscriptionCount === 0) {
      return NextResponse.json(
        {
          message:
            'No active push subscription found for your account on this device. Enable Push Notifications first.',
          ...result,
        },
        { status: 400 }
      );
    }

    if (result.sent === 0) {
      return NextResponse.json(
        {
          message: formatPushDeliveryErrors(result.errors),
          ...result,
        },
        { status: 502 }
      );
    }

    const partialNote =
      result.failed > 0
        ? ` (${result.failed} stale device subscription${result.failed === 1 ? '' : 's'} failed)`
        : '';

    return NextResponse.json({
      message: `Sent test notification to ${result.sent} device(s)${partialNote}.`,
      ...result,
    });
  } catch (error: unknown) {
    console.error('Send test push error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
