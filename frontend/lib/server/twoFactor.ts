import crypto from 'crypto';
import { queryOne, execute, parseJson } from '@/lib/server/db';
import {
  createSanctumToken,
  resolveUserRoleAndPermissions,
  getUserDepartmentScope,
} from '@/lib/server/auth';
import { getSmtpConfig, sendLoginOtpEmail } from '@/lib/server/mailer';

const OTP_EXPIRY_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 30;
const OTP_MAX_RESENDS = 3;

export interface LoginOtpRow {
  id: number;
  tenant_id: number | null;
  user_id: number;
  challenge_hash: string;
  otp_hash: string;
  email: string;
  attempts: number;
  max_attempts: number;
  resend_count: number;
  seconds_since_sent: number;
  seconds_left: number;
  consumed_at: string | null;
}

export interface LoginUserRow {
  id: number;
  name: string;
  email: string;
  password: string;
  role: string;
  role_id: number | null;
  status: 'active' | 'inactive';
  can_send_campaigns?: number | boolean;
  avatar: string | null;
  phone: string | null;
  tenant_id: number | null;
  team_id: number | null;
  t_id?: number | null;
  t_name?: string | null;
  t_slug?: string | null;
  t_status?: string | null;
  t_settings?: unknown;
  team_id_val?: number | null;
  team_name_val?: string | null;
  team_leader_id_val?: number | null;
}

export function isTwoFactorEmailEnabled(): boolean {
  const flag = (process.env.TWO_FACTOR_EMAIL_ENABLED || '').trim().toLowerCase();
  if (flag === 'false' || flag === '0') return false;
  if (flag === 'true' || flag === '1') return true;
  return getSmtpConfig().configured;
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function maskEmail(email: string): string {
  const parts = email.trim().split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const visiblePrefix = local.slice(0, Math.min(2, local.length));
  return `${visiblePrefix}***@${domain}`;
}

function getOtpHmacSecret(): string {
  return (
    process.env.TOKEN_ENCRYPTION_KEY ||
    process.env.SMTP_PASS ||
    'bchat-fallback-otp-hmac-key'
  ).trim();
}

function hashChallengeToken(challengeToken: string): string {
  return crypto.createHash('sha256').update(challengeToken).digest('hex');
}

function hashOtpCode(challengeToken: string, otpCode: string): string {
  return crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`${challengeToken}:${otpCode}`)
    .digest('hex');
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function formatSmtpDeliveryError(err: unknown): { message: string; status: number } {
  const rawMessage = err instanceof Error ? err.message : String(err || 'Mail delivery error');
  if (rawMessage.includes('5.7.139') || rawMessage.toLowerCase().includes('smtpclientauthentication')) {
    return {
      status: 503,
      message:
        'Unable to send OTP email: Microsoft 365 SMTP Client Authentication is disabled for this tenant (535 5.7.139). Enable Authenticated SMTP for the sender mailbox in Microsoft 365 Admin Center.',
    };
  }
  if (rawMessage.includes('535') || rawMessage.toLowerCase().includes('invalid login')) {
    return {
      status: 503,
      message:
        'Unable to send OTP email: SMTP authentication failed. Check Outlook email and app password configuration.',
    };
  }
  return {
    status: 503,
    message: `Unable to send OTP verification email: ${rawMessage}`,
  };
}

export async function ensureLoginOtpsTable(): Promise<void> {
  const g = globalThis as typeof globalThis & { __ineraktLoginOtpsReady?: boolean };
  if (g.__ineraktLoginOtpsReady) return;

  await execute(`
    CREATE TABLE IF NOT EXISTS login_otps (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      tenant_id BIGINT UNSIGNED NULL,
      user_id BIGINT UNSIGNED NOT NULL,
      challenge_hash CHAR(64) NOT NULL,
      otp_hash CHAR(64) NOT NULL,
      email VARCHAR(255) NOT NULL,
      attempts INT UNSIGNED NOT NULL DEFAULT 0,
      max_attempts INT UNSIGNED NOT NULL DEFAULT 5,
      resend_count INT UNSIGNED NOT NULL DEFAULT 0,
      last_sent_at DATETIME NOT NULL,
      expires_at DATETIME NOT NULL,
      consumed_at DATETIME NULL,
      ip_address VARCHAR(64) NULL,
      user_agent VARCHAR(255) NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uq_login_otps_challenge_hash (challenge_hash),
      KEY idx_login_otps_user_active (user_id, consumed_at, expires_at),
      CONSTRAINT fk_login_otps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  g.__ineraktLoginOtpsReady = true;
}

export async function loadUserForLoginById(userId: number): Promise<LoginUserRow | null> {
  return queryOne<LoginUserRow>(
    `SELECT u.*, t.id as t_id, t.name as t_name, t.slug as t_slug, t.status as t_status, t.settings as t_settings,
            tm.id as team_id_val, tm.name as team_name_val, tm.leader_id as team_leader_id_val
     FROM users u
     LEFT JOIN tenants t ON u.tenant_id = t.id
     LEFT JOIN teams tm ON u.team_id = tm.id
     WHERE u.id = ? LIMIT 1`,
    [userId]
  );
}

export async function buildAuthenticatedLoginPayload(user: LoginUserRow) {
  let tenantId = user.tenant_id;
  let tenantName = user.t_name ?? null;
  let tenantSlug = user.t_slug ?? null;
  let tenantSettings = parseJson(user.t_settings, {});

  if (!tenantId) {
    const defaultTenant = await queryOne<{
      id: number;
      name: string;
      slug: string;
      settings: unknown;
    }>('SELECT id, name, slug, settings FROM tenants LIMIT 1');
    if (defaultTenant) {
      tenantId = defaultTenant.id;
      tenantName = defaultTenant.name;
      tenantSlug = defaultTenant.slug;
      tenantSettings = parseJson(defaultTenant.settings, {});
      await execute('UPDATE users SET tenant_id = ? WHERE id = ?', [tenantId, user.id]);
    }
  }

  const token = await createSanctumToken(user.id);
  const { roleName, permissions } = await resolveUserRoleAndPermissions(user, tenantId);
  const team = user.team_id_val
    ? {
        id: user.team_id_val,
        name: user.team_name_val || '',
        leader_id: user.team_leader_id_val,
      }
    : null;
  const departmentScope = getUserDepartmentScope({ role: roleName, team });

  return {
    message: 'Logged in successfully',
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: roleName,
      status: user.status,
      can_send_campaigns:
        roleName === 'System Admin'
          ? true
          : Number(user.can_send_campaigns ?? 1) !== 0 && user.can_send_campaigns !== false,
      avatar: user.avatar,
      phone: user.phone,
      permissions,
      tenant_id: tenantId,
      tenant_name: tenantName,
      team_id: user.team_id,
      team,
      department_scope: departmentScope,
    },
    tenant: tenantId
      ? {
          id: tenantId,
          name: tenantName,
          slug: tenantSlug,
          settings: tenantSettings,
        }
      : null,
  };
}

export async function issueLoginOtpChallenge(input: {
  userId: number;
  tenantId: number | null;
  email: string;
  userName: string;
  workspaceName: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<{ challengeToken: string; maskedEmail: string; expiresInSeconds: number }> {
  await ensureLoginOtpsTable();

  // Invalidate any prior active OTP challenges for this user
  await execute(
    'UPDATE login_otps SET consumed_at = NOW() WHERE user_id = ? AND consumed_at IS NULL',
    [input.userId]
  );

  const challengeToken = crypto.randomBytes(32).toString('hex');
  const challengeHash = hashChallengeToken(challengeToken);
  const otpCode = generateSixDigitOtp();
  const otpHash = hashOtpCode(challengeToken, otpCode);

  const insertRes = await execute(
    `INSERT INTO login_otps (
       tenant_id, user_id, challenge_hash, otp_hash, email,
       attempts, max_attempts, resend_count,
       last_sent_at, expires_at, consumed_at, ip_address, user_agent, created_at
     ) VALUES (
       ?, ?, ?, ?, ?,
       0, ?, 0,
       NOW(), DATE_ADD(NOW(), INTERVAL ? MINUTE), NULL, ?, ?, NOW()
     )`,
    [
      input.tenantId,
      input.userId,
      challengeHash,
      otpHash,
      input.email,
      OTP_MAX_ATTEMPTS,
      OTP_EXPIRY_MINUTES,
      (input.ipAddress || '').slice(0, 64) || null,
      (input.userAgent || '').slice(0, 255) || null,
    ]
  );

  try {
    await sendLoginOtpEmail({
      to: input.email,
      userName: input.userName,
      otpCode,
      workspaceName: input.workspaceName,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });
  } catch (err) {
    // Clean up unsent challenge so no dangling un-deliverable OTP stays active
    await execute('DELETE FROM login_otps WHERE id = ?', [insertRes.insertId]).catch(() => {});
    throw err;
  }

  return {
    challengeToken,
    maskedEmail: maskEmail(input.email),
    expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
  };
}

export async function verifyLoginOtpChallenge(input: {
  challengeToken: string;
  otpCode: string;
}): Promise<{ ok: true; userId: number } | { ok: false; message: string; status: number }> {
  await ensureLoginOtpsTable();

  const token = input.challengeToken.trim();
  const otp = input.otpCode.replace(/\s+/g, '').trim();

  if (!token || !/^\d{6}$/.test(otp)) {
    return { ok: false, message: 'Enter a valid 6-digit verification code.', status: 422 };
  }

  const row = await queryOne<LoginOtpRow>(
    `SELECT *,
            TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS seconds_left,
            TIMESTAMPDIFF(SECOND, last_sent_at, NOW()) AS seconds_since_sent
     FROM login_otps
     WHERE challenge_hash = ?
     LIMIT 1`,
    [hashChallengeToken(token)]
  );

  if (!row || row.consumed_at) {
    return {
      ok: false,
      message: 'This verification session is invalid or has already been used. Please sign in again.',
      status: 401,
    };
  }

  if (Number(row.seconds_left) <= 0) {
    await execute('UPDATE login_otps SET consumed_at = NOW() WHERE id = ? AND consumed_at IS NULL', [
      row.id,
    ]);
    return {
      ok: false,
      message: 'Your verification code has expired. Please request a new code or sign in again.',
      status: 401,
    };
  }

  if (Number(row.attempts) >= Number(row.max_attempts)) {
    await execute('UPDATE login_otps SET consumed_at = NOW() WHERE id = ? AND consumed_at IS NULL', [
      row.id,
    ]);
    return {
      ok: false,
      message: 'Too many incorrect verification attempts. Please sign in again.',
      status: 429,
    };
  }

  const expectedHex = hashOtpCode(token, otp);
  const actualBuf = Buffer.from(row.otp_hash, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const isMatch =
    actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

  if (!isMatch) {
    const nextAttempts = Number(row.attempts) + 1;
    const lockedOut = nextAttempts >= Number(row.max_attempts);
    await execute(
      `UPDATE login_otps
       SET attempts = ?${lockedOut ? ', consumed_at = NOW()' : ''}
       WHERE id = ? AND consumed_at IS NULL`,
      [nextAttempts, row.id]
    );

    const remaining = Math.max(0, Number(row.max_attempts) - nextAttempts);
    return {
      ok: false,
      status: lockedOut ? 429 : 422,
      message: lockedOut
        ? 'Too many incorrect verification attempts. Please sign in again.'
        : `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  // Atomic consumption prevents concurrent replay of the same OTP
  const updateRes = await execute(
    'UPDATE login_otps SET consumed_at = NOW() WHERE id = ? AND consumed_at IS NULL',
    [row.id]
  );

  if (updateRes.affectedRows !== 1) {
    return {
      ok: false,
      message: 'This verification code has already been used. Please sign in again.',
      status: 401,
    };
  }

  return { ok: true, userId: Number(row.user_id) };
}

export async function resendLoginOtpChallenge(challengeToken: string): Promise<{
  ok: true;
  maskedEmail: string;
  expiresInSeconds: number;
} | {
  ok: false;
  message: string;
  status: number;
}> {
  await ensureLoginOtpsTable();
  const token = challengeToken.trim();
  if (!token) {
    return { ok: false, message: 'Verification session is missing.', status: 422 };
  }

  const row = await queryOne<LoginOtpRow>(
    `SELECT *,
            TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS seconds_left,
            TIMESTAMPDIFF(SECOND, last_sent_at, NOW()) AS seconds_since_sent
     FROM login_otps
     WHERE challenge_hash = ?
     LIMIT 1`,
    [hashChallengeToken(token)]
  );

  if (!row || row.consumed_at || Number(row.seconds_left) <= 0) {
    return {
      ok: false,
      message: 'Verification session expired or invalid. Please sign in again.',
      status: 401,
    };
  }

  if (Number(row.resend_count) >= OTP_MAX_RESENDS) {
    return {
      ok: false,
      message: 'Maximum OTP resend limit reached for this login attempt. Please sign in again.',
      status: 429,
    };
  }

  const elapsed = Number(row.seconds_since_sent);
  if (elapsed < OTP_RESEND_COOLDOWN_SECONDS) {
    const wait = OTP_RESEND_COOLDOWN_SECONDS - elapsed;
    return {
      ok: false,
      message: `Please wait ${wait} second${wait === 1 ? '' : 's'} before requesting another code.`,
      status: 429,
    };
  }

  const user = await loadUserForLoginById(Number(row.user_id));
  if (!user || user.status !== 'active') {
    return { ok: false, message: 'User account is inactive or unavailable.', status: 403 };
  }

  const newOtp = generateSixDigitOtp();
  const newOtpHash = hashOtpCode(token, newOtp);

  await sendLoginOtpEmail({
    to: row.email,
    userName: user.name,
    otpCode: newOtp,
    workspaceName: user.t_name || 'B Chat',
    expiresMinutes: OTP_EXPIRY_MINUTES,
  });

  await execute(
    `UPDATE login_otps
     SET otp_hash = ?, attempts = 0, resend_count = resend_count + 1,
         last_sent_at = NOW(), expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE)
     WHERE id = ? AND consumed_at IS NULL`,
    [newOtpHash, OTP_EXPIRY_MINUTES, row.id]
  );

  return {
    ok: true,
    maskedEmail: maskEmail(row.email),
    expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
  };
}
