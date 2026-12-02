import { NextRequest, NextResponse } from 'next/server';
import { requireCampaignAccess } from '@/lib/server/auth';
import { resolveCampaignAudience } from '@/lib/server/campaigns';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireCampaignAccess(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const { target_type, target_ids } = body;

    const ids: number[] = Array.isArray(target_ids) ? target_ids.map(Number).filter(Boolean) : [];
    const contacts = await resolveCampaignAudience(user.tenant_id, target_type, ids, {
      includeOptedOut: true,
      user,
    });

    const eligible = contacts.filter((c) => c.opt_in_status !== 'opted_out');
    const excludedOptedOut = contacts.length - eligible.length;

    return NextResponse.json({
      total: eligible.length,
      excluded_opted_out: excludedOptedOut,
      sample: eligible.slice(0, 5),
    });
  } catch (error: any) {
    console.error('Audience preview error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
