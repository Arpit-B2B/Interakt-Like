import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';
import { encryptSecret, decryptSecret, maskSecret } from '@/lib/server/crypto';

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
    const body = await request.json();
    const { phone_number_id, whatsapp_business_account_id, display_phone_number, access_token, webhook_verify_token } = body;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const existing = await queryOne<any>(
      'SELECT id, encrypted_access_token, webhook_verify_token FROM whatsapp_accounts WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    const hasNewToken = Boolean(access_token && typeof access_token === 'string' && access_token.trim() && access_token !== 'sample_token');
    const plaintextToken = hasNewToken
      ? access_token.trim()
      : decryptSecret(existing?.encrypted_access_token);

    if (!phone_number_id || !whatsapp_business_account_id || !display_phone_number || !plaintextToken) {
      return NextResponse.json(
        { errors: { phone_number_id: ['Phone number ID, WABA ID, display number, and access token are required.'] } },
        { status: 422 }
      );
    }

    const encryptedToken = encryptSecret(plaintextToken);
    const resolvedVerifyToken =
      (typeof webhook_verify_token === 'string' && webhook_verify_token.trim()) ||
      existing?.webhook_verify_token ||
      (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim() ||
      crypto.randomBytes(16).toString('hex');

    let accountId: number;

    if (existing) {
      await execute(
        `UPDATE whatsapp_accounts 
         SET phone_number_id = ?, whatsapp_business_account_id = ?, display_phone_number = ?, encrypted_access_token = ?, webhook_verify_token = ?, status = 'connected', connected_at = ?, updated_at = ?
         WHERE id = ?`,
        [
          phone_number_id,
          whatsapp_business_account_id,
          display_phone_number,
          encryptedToken,
          resolvedVerifyToken,
          nowStr,
          nowStr,
          existing.id,
        ]
      );
      accountId = existing.id;
    } else {
      const res = await execute(
        `INSERT INTO whatsapp_accounts (tenant_id, phone_number_id, whatsapp_business_account_id, display_phone_number, encrypted_access_token, webhook_verify_token, status, connected_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'connected', ?, ?, ?)`,
        [
          user.tenant_id,
          phone_number_id,
          whatsapp_business_account_id,
          display_phone_number,
          encryptedToken,
          resolvedVerifyToken,
          nowStr,
          nowStr,
          nowStr,
        ]
      );
      accountId = res.insertId;
    }

    const account = await queryOne<any>('SELECT * FROM whatsapp_accounts WHERE id = ?', [accountId]);

    return NextResponse.json({
      message: 'WhatsApp Cloud API account connected successfully',
      data: {
        id: account.id,
        tenant_id: account.tenant_id,
        phone_number_id: account.phone_number_id,
        whatsapp_business_account_id: account.whatsapp_business_account_id,
        display_phone_number: account.display_phone_number,
        webhook_verify_token: account.webhook_verify_token,
        status: account.status,
        has_token: true,
        masked_token: maskSecret(plaintextToken),
        connected_at: toIsoString(account.connected_at),
      },
    });
  } catch (error: any) {
    console.error('WhatsApp connect error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
