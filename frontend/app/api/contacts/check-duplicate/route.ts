import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { findExistingContactByPhone, normalizePhone } from '@/lib/server/contacts';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const phone = request.nextUrl.searchParams.get('phone');
    const excludeId = request.nextUrl.searchParams.get('exclude_id');

    if (!phone || phone.trim().length < 6) {
      return NextResponse.json({ exists: false });
    }

    const norm = normalizePhone(phone);
    if (!norm.valid && norm.digits.length < 7) {
      return NextResponse.json({ exists: false });
    }

    const existing = await findExistingContactByPhone(
      user.tenant_id,
      phone,
      excludeId ? Number(excludeId) : undefined
    );

    if (existing) {
      return NextResponse.json({
        exists: true,
        contact: {
          id: existing.id,
          name: existing.name,
          phone: existing.phone,
          company: existing.company || null,
          owner_name: existing.owner_name || 'Unassigned',
        },
      });
    }

    return NextResponse.json({ exists: false });
  } catch (error: any) {
    console.error('Check duplicate contact error:', error);
    return NextResponse.json({ exists: false, error: error.message }, { status: 500 });
  }
}
