import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireCampaignAccess, hasPermission } from '@/lib/server/auth';
import { processDueScheduledCampaigns } from '@/lib/server/campaigns';

export const dynamic = 'force-dynamic';

function verifyCronSecret(authHeader: string | null): boolean {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret || !authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const token = authHeader.slice(7).trim();
  const tokenBuf = Buffer.from(token, 'utf8');
  const secretBuf = Buffer.from(cronSecret, 'utf8');
  if (tokenBuf.length !== secretBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(tokenBuf, secretBuf);
}

export async function POST(request: NextRequest) {
  try {
    const isCronAuthorized = verifyCronSecret(request.headers.get('authorization'));

    if (!isCronAuthorized) {
      const authOrResponse = await requireCampaignAccess(request);
      if (authOrResponse instanceof NextResponse) {
        return authOrResponse;
      }
      const { user } = authOrResponse;
      if (
        user.role !== 'System Admin' &&
        !hasPermission(user, 'manage_campaigns')
      ) {
        return NextResponse.json(
          { message: 'Unauthorized: Permission "manage_campaigns" or valid CRON_SECRET required.' },
          { status: 403 }
        );
      }
    }

    const result = await processDueScheduledCampaigns();

    return NextResponse.json({
      message:
        result.processed_count > 0
          ? `Processed ${result.processed_count} due scheduled campaign(s).`
          : 'No scheduled campaigns due for execution.',
      ...result,
    });
  } catch (error: any) {
    console.error('Process scheduled campaigns error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
