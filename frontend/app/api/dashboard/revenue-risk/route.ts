import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { calculateRevenueRisk } from '@/lib/server/revenueRisk';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const tenantId = authOrResponse.user.tenant_id;
    const data = await calculateRevenueRisk(tenantId);

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Revenue risk error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
