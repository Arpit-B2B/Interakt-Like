import { NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/server/db';
import {
  verifyPassword,
  ensureUsersCampaignAccessColumn,
} from '@/lib/server/auth';
import {
  LoginUserRow,
  buildAuthenticatedLoginPayload,
  formatSmtpDeliveryError,
  isTwoFactorEmailEnabled,
  isValidEmailFormat,
  issueLoginOtpChallenge,
} from '@/lib/server/twoFactor';

export async function POST(request: Request) {
  try {
    await ensureUsersCampaignAccessColumn();
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { errors: { email: ['The email and password fields are required.'] } },
        { status: 422 }
      );
    }

    const user = await queryOne<LoginUserRow>(
      `SELECT u.*, t.id as t_id, t.name as t_name, t.slug as t_slug, t.status as t_status, t.settings as t_settings,
              tm.id as team_id_val, tm.name as team_name_val, tm.leader_id as team_leader_id_val
       FROM users u
       LEFT JOIN tenants t ON u.tenant_id = t.id
       LEFT JOIN teams tm ON u.team_id = tm.id
       WHERE u.email = ?`,
      [email]
    );

    if (!user || !(await verifyPassword(password, user.password))) {
      return NextResponse.json(
        {
          message: 'The provided credentials do not match our records.',
          errors: { email: ['The provided credentials do not match our records.'] },
        },
        { status: 422 }
      );
    }

    if (user.status !== 'active') {
      return NextResponse.json({ message: 'Your account is deactivated.' }, { status: 403 });
    }

    let tenantId = user.tenant_id;
    let tenantName = user.t_name ?? null;
    if (!tenantId) {
      const defaultTenant = await queryOne<{ id: number; name: string }>(
        'SELECT id, name FROM tenants LIMIT 1'
      );
      if (defaultTenant) {
        tenantId = defaultTenant.id;
        tenantName = defaultTenant.name;
        await execute('UPDATE users SET tenant_id = ? WHERE id = ?', [tenantId, user.id]);
        user.tenant_id = tenantId;
        user.t_name = tenantName;
      }
    }

    if (user.t_status === 'suspended') {
      return NextResponse.json(
        { message: 'Your company workspace has been suspended. Please contact support.' },
        { status: 403 }
      );
    }

    if (isTwoFactorEmailEnabled()) {
      if (!isValidEmailFormat(user.email || '')) {
        return NextResponse.json(
          {
            message:
              'Your account email address is incomplete or invalid for receiving 2FA verification codes. Ask an administrator to update your account email.',
          },
          { status: 422 }
        );
      }

      const forwardedFor = request.headers.get('x-forwarded-for') || '';
      const ipAddress = forwardedFor.split(',')[0]?.trim() || null;

      try {
        const challenge = await issueLoginOtpChallenge({
          userId: user.id,
          tenantId: tenantId ?? null,
          email: user.email,
          userName: user.name,
          workspaceName: tenantName || 'B Chat',
          ipAddress,
          userAgent: request.headers.get('user-agent'),
        });

        return NextResponse.json({
          requires_2fa: true,
          message: `We sent a 6-digit verification code to ${challenge.maskedEmail}.`,
          challenge_token: challenge.challengeToken,
          masked_email: challenge.maskedEmail,
          expires_in_seconds: challenge.expiresInSeconds,
        });
      } catch (mailErr: unknown) {
        console.error('2FA OTP email delivery error:', mailErr);
        const formatted = formatSmtpDeliveryError(mailErr);
        return NextResponse.json({ message: formatted.message }, { status: formatted.status });
      }
    }

    const payload = await buildAuthenticatedLoginPayload(user);
    return NextResponse.json(payload);
  } catch (error: unknown) {
    console.error('Login error:', error);
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
