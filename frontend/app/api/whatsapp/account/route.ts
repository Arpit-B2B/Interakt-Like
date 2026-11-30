import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { queryOne, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;

    const account = await queryOne<any>(
      'SELECT * FROM whatsapp_accounts WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    if (!account) {
      return NextResponse.json({ connected: false, account: null });
    }

    return NextResponse.json({
      connected: account.status === 'connected',
      account: {
        id: account.id,
        phone_number_id: account.phone_number_id,
        whatsapp_business_account_id: account.whatsapp_business_account_id,
        display_phone_number: account.display_phone_number,
        status: account.status,
        has_token: Boolean(account.encrypted_access_token && account.encrypted_access_token !== 'sample_token'),
        masked_token: account.encrypted_access_token && account.encrypted_access_token !== 'sample_token'
          ? `${account.encrypted_access_token.slice(0, 8)}...${account.encrypted_access_token.slice(-6)}`
          : null,
        webhook_verify_token: account.webhook_verify_token || 'waba_webhook_secret_token',
        connected_at: toIsoString(account.connected_at),
      },
    });
  } catch (error: any) {
    console.error('WhatsApp account error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
