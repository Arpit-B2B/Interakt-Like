import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne } from '@/lib/server/db';
import {
  safeDecryptSecret,
  subscribeMetaAppToWaba,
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

    const wabaId =
      (typeof body?.whatsapp_business_account_id === 'string' &&
        body.whatsapp_business_account_id.trim()) ||
      String(account?.whatsapp_business_account_id || '').trim();

    const incomingToken =
      typeof body?.access_token === 'string' ? body.access_token.trim() : '';
    const hasIncomingToken = Boolean(incomingToken && incomingToken !== 'sample_token');
    const resolvedToken = hasIncomingToken
      ? incomingToken
      : safeDecryptSecret(account?.encrypted_access_token);

    if (!wabaId || !resolvedToken) {
      return NextResponse.json(
        {
          success: false,
          message:
            'WABA ID and Access Token are required to subscribe your Meta App to WABA webhooks.',
        },
        { status: 400 }
      );
    }

    const result = await subscribeMetaAppToWaba({
      wabaId,
      accessToken: resolvedToken,
      overrideCallbackUri:
        typeof body?.override_callback_uri === 'string'
          ? body.override_callback_uri
          : undefined,
      verifyToken:
        typeof body?.verify_token === 'string' ? body.verify_token : undefined,
    });

    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error: unknown) {
    console.error('Subscribe Meta App to WABA error:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : 'Internal server error while subscribing app.',
      },
      { status: 500 }
    );
  }
}
