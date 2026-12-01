import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne } from '@/lib/server/db';
import { decryptSecret } from '@/lib/server/crypto';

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

    const account = await queryOne<any>(
      'SELECT * FROM whatsapp_accounts WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    const accessToken = decryptSecret(account?.encrypted_access_token);

    if (!account || !account.phone_number_id || !accessToken) {
      return NextResponse.json(
        {
          success: false,
          message: 'No WhatsApp account or access token found. Please save your credentials first.',
        },
        { status: 400 }
      );
    }

    // Ping Meta Graph API
    const metaUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(
      account.phone_number_id
    )}?access_token=${encodeURIComponent(accessToken)}`;

    const metaRes = await fetch(metaUrl);
    const metaData = await metaRes.json();

    if (!metaRes.ok || metaData.error) {
      return NextResponse.json(
        {
          success: false,
          message: metaData.error?.message || 'Meta API returned an error verifying credentials.',
          error: metaData.error,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Successfully connected and verified with Meta WhatsApp Cloud API!',
      data: {
        id: metaData.id,
        verified_name: metaData.verified_name,
        display_phone_number: metaData.display_phone_number,
        code_verification_status: metaData.code_verification_status,
        quality_rating: metaData.quality_rating,
        platform_type: metaData.platform_type,
        webhook_configuration: metaData.webhook_configuration,
      },
    });
  } catch (error: any) {
    console.error('Test Meta connection error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Internal server error while contacting Meta.' },
      { status: 500 }
    );
  }
}
