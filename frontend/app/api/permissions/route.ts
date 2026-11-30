import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { query } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const permissions = await query<any>(
      'SELECT id, name, display_name, category, description FROM permissions ORDER BY category ASC, id ASC'
    );

    const result = permissions.map((p) => ({
      id: p.id,
      key: p.name,
      name: p.name,
      display_name: p.display_name,
      category: p.category,
      description: p.description,
    }));

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Permissions list error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
