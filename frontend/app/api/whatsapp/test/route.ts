import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne } from '@/lib/server/db';
import {
  detectRuntimeWebhookEnvironment,
  runMetaPreflightValidation,
  runWebhookSelfCheck,
  safeDecryptSecret,
  type WhatsAppAccountRow,
} from '@/lib/server/whatsappConfig';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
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

    const body = await request.json().catch(() => ({}));
    const account = await queryOne<WhatsAppAccountRow>(
      'SELECT * FROM whatsapp_accounts WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    const targetPhoneNumberId =
      (typeof body?.phone_number_id === 'string' && body.phone_number_id.trim()) ||
      String(account?.phone_number_id || '').trim();
    const targetWabaId =
      (typeof body?.whatsapp_business_account_id === 'string' &&
        body.whatsapp_business_account_id.trim()) ||
      String(account?.whatsapp_business_account_id || '').trim();
    const targetDisplayNumber =
      (typeof body?.display_phone_number === 'string' && body.display_phone_number.trim()) ||
      String(account?.display_phone_number || '').trim();

    const incomingToken =
      typeof body?.access_token === 'string' ? body.access_token.trim() : '';
    const hasIncomingToken = Boolean(incomingToken && incomingToken !== 'sample_token');
    const savedToken = safeDecryptSecret(account?.encrypted_access_token);
    const resolvedToken = hasIncomingToken ? incomingToken : savedToken;

    const runtimeEnv = await detectRuntimeWebhookEnvironment(request, account);
    const verifyToken =
      (typeof body?.webhook_verify_token === 'string' && body.webhook_verify_token.trim()) ||
      String(account?.webhook_verify_token || '').trim() ||
      (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();

    if (body?.webhook_only === true) {
      const webhookCheck = await runWebhookSelfCheck({ runtimeEnv, verifyToken });
      const webhookOk =
        webhookCheck.local_handshake.ok &&
        webhookCheck.signature_check.ok &&
        (!webhookCheck.public_handshake.checked || webhookCheck.public_handshake.ok);
      return NextResponse.json({
        success: webhookOk,
        webhook_only: true,
        message: webhookOk
          ? 'Webhook handshake and signature verification checks passed.'
          : 'One or more webhook readiness checks need attention.',
        webhook_config: runtimeEnv,
        webhook_check: webhookCheck,
      });
    }

    if (!targetPhoneNumberId || !resolvedToken) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Phone Number ID and Access Token are required to validate against Meta Cloud API.',
          webhook_config: runtimeEnv,
        },
        { status: 400 }
      );
    }

    const [preflight, webhookCheck] = await Promise.all([
      runMetaPreflightValidation({
        phoneNumberId: targetPhoneNumberId,
        wabaId: targetWabaId,
        displayPhoneNumber: targetDisplayNumber,
        accessToken: resolvedToken,
        usingSavedToken: !hasIncomingToken && Boolean(savedToken),
        expectedCallbackUrl: runtimeEnv.callback_url,
      }),
      body?.include_webhook_check === false
        ? Promise.resolve(null)
        : runWebhookSelfCheck({ runtimeEnv, verifyToken }),
    ]);

    return NextResponse.json(
      {
        ...preflight,
        is_preflight: Boolean(
          typeof body?.phone_number_id === 'string' &&
            body.phone_number_id.trim() &&
            body.phone_number_id.trim() !== String(account?.phone_number_id || '').trim()
        ),
        webhook_config: runtimeEnv,
        webhook_check: webhookCheck,
      },
      { status: preflight.success ? 200 : 400 }
    );
  } catch (error: unknown) {
    console.error('Test Meta connection error:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Internal server error while contacting Meta.',
      },
      { status: 500 }
    );
  }
}
