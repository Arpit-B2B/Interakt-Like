import { NextRequest, NextResponse } from 'next/server';
import { verifyMetaWebhook, processWebhookEvent } from '@/lib/server/whatsapp';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;

  // Support both dot notation (hub.mode) and underscore notation (hub_mode)
  const mode = searchParams.get('hub.mode') || searchParams.get('hub_mode');
  const token = searchParams.get('hub.verify_token') || searchParams.get('hub_verify_token');
  const challenge = searchParams.get('hub.challenge') || searchParams.get('hub_challenge');

  const result = await verifyMetaWebhook(mode, token, challenge);

  if (result !== null) {
    return new NextResponse(result, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return new NextResponse('Forbidden', { status: 403 });
}

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json();
    await processWebhookEvent(payload);
    return NextResponse.json({ status: 'EVENT_RECEIVED' }, { status: 200 });
  } catch (error: any) {
    console.error('Webhook error:', error);
    // Meta requires 200 OK to acknowledge receipt
    return NextResponse.json({ status: 'EVENT_RECEIVED' }, { status: 200 });
  }
}
