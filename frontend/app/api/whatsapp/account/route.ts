import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, toIsoString } from '@/lib/server/db';
import { maskSecret } from '@/lib/server/crypto';
import {
  detectRuntimeWebhookEnvironment,
  maskAppSecret,
  safeDecryptSecret,
  type WhatsAppAccountRow,
} from '@/lib/server/whatsappConfig';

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

    const account = await queryOne<WhatsAppAccountRow>(
      'SELECT * FROM whatsapp_accounts WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    const webhookConfig = await detectRuntimeWebhookEnvironment(request, account);

    if (!account) {
      return NextResponse.json({
        connected: false,
        account: null,
        webhook_config: webhookConfig,
      });
    }

    const plaintextToken = safeDecryptSecret(account.encrypted_access_token);
    const hasToken = Boolean(plaintextToken && plaintextToken !== 'sample_token');
    const plaintextAppSecret = safeDecryptSecret(account.encrypted_app_secret);
    const hasAppSecret = Boolean(plaintextAppSecret);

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
        has_app_secret: hasAppSecret,
        masked_app_secret: hasAppSecret ? maskAppSecret(plaintextAppSecret) : null,
        webhook_verify_token:
          account.webhook_verify_token ||
          (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim() ||
          '',
        connected_at: toIsoString(account.connected_at),
      },
      webhook_config: webhookConfig,
    });
  } catch (error: unknown) {
    console.error('WhatsApp account error:', error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    );
  }
}
