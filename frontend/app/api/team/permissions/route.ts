import { NextResponse } from 'next/server';
import { SYSTEM_PERMISSIONS } from '@/lib/server/permissions';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    permissions: SYSTEM_PERMISSIONS,
  });
}
