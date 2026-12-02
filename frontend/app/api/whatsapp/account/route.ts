import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, toIsoString } from '@/lib/server/db';
import { decryptSecret, maskSecret } from '@/lib/server/crypto';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_settings')) {
      return NextResponse.json(
        { message: 'Unauthorized. WhatsApp Cloud settings are restricted to Admin users.' },
        { status: 403 }
      );
    }

    const account = await queryOne<any>(
      'SELECT * FROM whatsapp_accounts WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    if (!account) {
      return NextResponse.json({ connected: false, account: null });
    }

    const plaintextToken = decryptSecret(account.encrypted_access_token);
    const hasToken = Boolean(plaintextToken && plaintextToken !== 'sample_token');

    return NextResponse.json({
      connected: account.status === 'connected',
      account: {
        id: account.id,
        phone_number_id: account.phone_number_id,
        whatsapp_business_account_id: account.whatsapp_business_account_id,
        display_phone_number: account.display_phone_number,
        status: account.status,
        has_token: hasToken,
        masked_token: hasToken ? maskSecret(plaintextToken) : null,
        webhook_verify_token:
          account.webhook_verify_token ||
          (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim() ||
          '',
        connected_at: toIsoString(account.connected_at),
      },
    });
  } catch (error: any) {
    console.error('WhatsApp account error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
