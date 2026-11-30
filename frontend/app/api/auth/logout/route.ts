import { NextResponse } from 'next/server';
import { requireAuth, revokeToken } from '@/lib/server/auth';

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    if (authOrResponse.token) {
      await revokeToken(authOrResponse.token);
    }

    return NextResponse.json({ message: 'Logged out successfully' });
  } catch (error: any) {
    console.error('Logout error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
