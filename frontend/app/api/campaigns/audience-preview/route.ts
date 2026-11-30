import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { query } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const body = await request.json();
    const { target_type, target_ids } = body;

    const ids: number[] = Array.isArray(target_ids) ? target_ids.map(Number).filter(Boolean) : [];

    let sql = `SELECT DISTINCT c.id, c.name, c.phone, c.company, c.email, COALESCE(c.opt_in_status, 'opted_in') as opt_in_status FROM contacts c WHERE c.tenant_id = ?`;
    const params: any[] = [user.tenant_id];

    if (target_type === 'groups') {
      if (ids.length === 0) {
        return NextResponse.json({ total: 0, excluded_opted_out: 0, sample: [] });
      }
      sql += ` AND EXISTS (SELECT 1 FROM contact_group_members cgm WHERE cgm.contact_id = c.id AND cgm.group_id IN (${ids.map(() => '?').join(',')}))`;
      params.push(...ids);
    } else if (target_type === 'tags') {
      if (ids.length === 0) {
        return NextResponse.json({ total: 0, excluded_opted_out: 0, sample: [] });
      }
      sql += ` AND EXISTS (SELECT 1 FROM contact_tags ct WHERE ct.contact_id = c.id AND ct.tag_id IN (${ids.map(() => '?').join(',')}))`;
      params.push(...ids);
    } else if (target_type === 'contacts') {
      if (ids.length === 0) {
        return NextResponse.json({ total: 0, excluded_opted_out: 0, sample: [] });
      }
      sql += ` AND c.id IN (${ids.map(() => '?').join(',')})`;
      params.push(...ids);
    }
    // target_type === 'all' queries all contacts in tenant

    sql += ' ORDER BY c.name ASC';

    const contacts = await query<any>(sql, params);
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
