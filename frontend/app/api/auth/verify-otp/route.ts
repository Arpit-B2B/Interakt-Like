import { NextResponse } from 'next/server';
import {
  buildAuthenticatedLoginPayload,
  loadUserForLoginById,
  verifyLoginOtpChallenge,
} from '@/lib/server/twoFactor';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const challengeToken = typeof body?.challenge_token === 'string' ? body.challenge_token : '';
    const otpCode = typeof body?.otp === 'string' ? body.otp : String(body?.otp ?? '');

    const result = await verifyLoginOtpChallenge({
      challengeToken,
      otpCode,
    });

    if (!result.ok) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }

    const user = await loadUserForLoginById(result.userId);
    if (!user || user.status !== 'active') {
      return NextResponse.json({ message: 'Your account is deactivated.' }, { status: 403 });
    }

    if (user.t_status === 'suspended') {
      return NextResponse.json(
        { message: 'Your company workspace has been suspended. Please contact support.' },
        { status: 403 }
      );
    }

    const payload = await buildAuthenticatedLoginPayload(user);
    return NextResponse.json(payload);
  } catch (error: unknown) {
    console.error('Verify OTP error:', error);
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
