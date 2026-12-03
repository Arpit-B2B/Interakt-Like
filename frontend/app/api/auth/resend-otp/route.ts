import { NextResponse } from 'next/server';
import {
  formatSmtpDeliveryError,
  resendLoginOtpChallenge,
} from '@/lib/server/twoFactor';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const challengeToken = typeof body?.challenge_token === 'string' ? body.challenge_token : '';

    const result = await resendLoginOtpChallenge(challengeToken);
    if (!result.ok) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }

    return NextResponse.json({
      message: `A new 6-digit verification code was sent to ${result.maskedEmail}.`,
      masked_email: result.maskedEmail,
      expires_in_seconds: result.expiresInSeconds,
    });
  } catch (error: unknown) {
    console.error('Resend OTP error:', error);
    const formatted = formatSmtpDeliveryError(error);
    return NextResponse.json({ message: formatted.message }, { status: formatted.status });
  }
}
