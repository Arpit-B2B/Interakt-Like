import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { savePushSubscription, removePushSubscription } from '@/lib/server/push';

export const dynamic = 'force-dynamic';

function isValidHttpsUrl(raw: string): boolean {
  if (!raw || !raw.startsWith('https://')) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
    const p256dh = typeof body?.keys?.p256dh === 'string' ? body.keys.p256dh.trim() : '';
    const auth = typeof body?.keys?.auth === 'string' ? body.keys.auth.trim() : '';

    if (!isValidHttpsUrl(endpoint) || p256dh.length < 20 || auth.length < 10) {
      return NextResponse.json(
        { message: 'Valid HTTPS push subscription endpoint and encryption keys are required.' },
        { status: 422 }
      );
    }

    await savePushSubscription({
      tenantId: user.tenant_id,
      userId: user.id,
      endpoint,
      p256dh,
      auth,
      userAgent: request.headers.get('user-agent'),
    });

    return NextResponse.json({ message: 'Push subscription enabled.' }, { status: 201 });
  } catch (error: unknown) {
    console.error('Save push subscription error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json().catch(() => ({}));
    const urlEndpoint = new URL(request.url).searchParams.get('endpoint');
    const endpoint =
      typeof body?.endpoint === 'string' && body.endpoint.trim()
        ? body.endpoint.trim()
        : urlEndpoint?.trim() || null;

    await removePushSubscription({
      tenantId: user.tenant_id,
      userId: user.id,
      endpoint,
    });

    return NextResponse.json({ message: 'Push subscription removed.' });
  } catch (error: unknown) {
    console.error('Delete push subscription error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
