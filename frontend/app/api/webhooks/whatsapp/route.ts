import { NextRequest, NextResponse } from 'next/server';
import { verifyMetaWebhook, processWebhookEvent } from '@/lib/server/whatsapp';
import { verifyMetaWebhookRequestSignature } from '@/lib/server/whatsappConfig';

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
    const rawBody = await request.text();
    const signatureHeader = request.headers.get('x-hub-signature-256');
    const sigCheck = await verifyMetaWebhookRequestSignature(rawBody, signatureHeader);

    if (!sigCheck.valid) {
      console.warn('Rejected Meta webhook request:', sigCheck.reason);
      return NextResponse.json(
        { message: sigCheck.reason || 'Invalid webhook signature' },
        { status: sigCheck.status }
      );
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ message: 'Invalid JSON payload' }, { status: 400 });
    }

    await processWebhookEvent(payload);
    return NextResponse.json({ status: 'EVENT_RECEIVED' }, { status: 200 });
  } catch (error: unknown) {
    console.error('Webhook error:', error);
    // Meta requires 200 OK to acknowledge receipt after signature verification passes
    return NextResponse.json({ status: 'EVENT_RECEIVED' }, { status: 200 });
  }
}
