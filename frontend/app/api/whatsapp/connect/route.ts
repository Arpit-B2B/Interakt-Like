import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';
import { encryptSecret, maskSecret } from '@/lib/server/crypto';
import { clearMetaQuotaCache } from '@/lib/server/quota';
import {
  detectRuntimeWebhookEnvironment,
  ensureWhatsappAppSecretColumn,
  hasWhatsappAppSecretColumn,
  maskAppSecret,
  safeDecryptSecret,
  type WhatsAppAccountRow,
} from '@/lib/server/whatsappConfig';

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
    const {
      phone_number_id,
      whatsapp_business_account_id,
      display_phone_number,
      access_token,
      webhook_verify_token,
      meta_app_secret,
      clear_app_secret,
    } = body;

    const cleanPhoneNumberId =
      typeof phone_number_id === 'string' ? phone_number_id.trim() : '';
    const cleanWabaId =
      typeof whatsapp_business_account_id === 'string'
        ? whatsapp_business_account_id.trim()
        : '';
    const cleanDisplayNumber =
      typeof display_phone_number === 'string' ? display_phone_number.trim() : '';
    const cleanVerifyToken =
      typeof webhook_verify_token === 'string' ? webhook_verify_token.trim() : '';
    const cleanAppSecret =
      typeof meta_app_secret === 'string' ? meta_app_secret.trim() : '';
    const wantsClearAppSecret = clear_app_secret === true;

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    if (cleanAppSecret || wantsClearAppSecret) {
      const colReady = await ensureWhatsappAppSecretColumn();
      if (!colReady) {
        return NextResponse.json(
          {
            message:
              'Database column whatsapp_accounts.encrypted_app_secret is missing. Run `npm run migrate` in frontend or configure META_APP_SECRET in .env.local.',
          },
          { status: 500 }
        );
      }
    }

    const existing = await queryOne<WhatsAppAccountRow>(
      'SELECT * FROM whatsapp_accounts WHERE tenant_id = ? LIMIT 1',
      [user.tenant_id]
    );

    const hasNewToken = Boolean(
      access_token &&
        typeof access_token === 'string' &&
        access_token.trim() &&
        access_token.trim() !== 'sample_token'
    );
    const plaintextToken = hasNewToken
      ? access_token.trim()
      : safeDecryptSecret(existing?.encrypted_access_token);

    if (!cleanPhoneNumberId || !cleanWabaId || !cleanDisplayNumber || !plaintextToken) {
      return NextResponse.json(
        {
          errors: {
            phone_number_id: [
              'Phone number ID, WABA ID, display number, and access token are required.',
            ],
          },
        },
        { status: 422 }
      );
    }

    const encryptedToken = encryptSecret(plaintextToken);
    const resolvedVerifyToken =
      cleanVerifyToken ||
      existing?.webhook_verify_token ||
      (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim() ||
      crypto.randomBytes(16).toString('hex');

    const hasAppSecretCol = await hasWhatsappAppSecretColumn();
    const nextEncryptedAppSecret = wantsClearAppSecret
      ? null
      : cleanAppSecret
      ? encryptSecret(cleanAppSecret)
      : existing?.encrypted_app_secret ?? null;

    const credentialsChanged = Boolean(
      existing &&
        (String(existing.phone_number_id || '').trim() !== cleanPhoneNumberId ||
          String(existing.whatsapp_business_account_id || '').trim() !== cleanWabaId)
    );

    let accountId: number;

    if (existing) {
      if (hasAppSecretCol) {
        await execute(
          `UPDATE whatsapp_accounts 
           SET phone_number_id = ?, whatsapp_business_account_id = ?, display_phone_number = ?, encrypted_access_token = ?, encrypted_app_secret = ?, webhook_verify_token = ?, status = 'connected', connected_at = ?, updated_at = ?
           WHERE id = ?`,
          [
            cleanPhoneNumberId,
            cleanWabaId,
            cleanDisplayNumber,
            encryptedToken,
            nextEncryptedAppSecret,
            resolvedVerifyToken,
            nowStr,
            nowStr,
            existing.id,
          ]
        );
      } else {
        await execute(
          `UPDATE whatsapp_accounts 
           SET phone_number_id = ?, whatsapp_business_account_id = ?, display_phone_number = ?, encrypted_access_token = ?, webhook_verify_token = ?, status = 'connected', connected_at = ?, updated_at = ?
           WHERE id = ?`,
          [
            cleanPhoneNumberId,
            cleanWabaId,
            cleanDisplayNumber,
            encryptedToken,
            resolvedVerifyToken,
            nowStr,
            nowStr,
            existing.id,
          ]
        );
      }
      accountId = existing.id;
    } else {
      if (hasAppSecretCol) {
        const res = await execute(
          `INSERT INTO whatsapp_accounts (tenant_id, phone_number_id, whatsapp_business_account_id, display_phone_number, encrypted_access_token, encrypted_app_secret, webhook_verify_token, status, connected_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'connected', ?, ?, ?)`,
          [
            user.tenant_id,
            cleanPhoneNumberId,
            cleanWabaId,
            cleanDisplayNumber,
            encryptedToken,
            nextEncryptedAppSecret,
            resolvedVerifyToken,
            nowStr,
            nowStr,
            nowStr,
          ]
        );
        accountId = res.insertId;
      } else {
        const res = await execute(
          `INSERT INTO whatsapp_accounts (tenant_id, phone_number_id, whatsapp_business_account_id, display_phone_number, encrypted_access_token, webhook_verify_token, status, connected_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'connected', ?, ?, ?)`,
          [
            user.tenant_id,
            cleanPhoneNumberId,
            cleanWabaId,
            cleanDisplayNumber,
            encryptedToken,
            resolvedVerifyToken,
            nowStr,
            nowStr,
            nowStr,
          ]
        );
        accountId = res.insertId;
      }
    }

    clearMetaQuotaCache(user.tenant_id);

    const account = await queryOne<WhatsAppAccountRow>(
      'SELECT * FROM whatsapp_accounts WHERE id = ?',
      [accountId]
    );
    if (!account) {
      return NextResponse.json({ message: 'Connected WhatsApp account could not be reloaded.' }, { status: 500 });
    }
    const webhookConfig = await detectRuntimeWebhookEnvironment(request, account);
    const plaintextAppSecret = safeDecryptSecret(account?.encrypted_app_secret);

    return NextResponse.json({
      message: 'WhatsApp Cloud API account connected successfully',
      reused_existing_token: !hasNewToken,
      credentials_changed: credentialsChanged,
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
        has_app_secret: Boolean(plaintextAppSecret),
        masked_app_secret: plaintextAppSecret ? maskAppSecret(plaintextAppSecret) : null,
        connected_at: toIsoString(account.connected_at),
      },
      webhook_config: webhookConfig,
    });
  } catch (error: unknown) {
    console.error('WhatsApp connect error:', error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    );
  }
}
