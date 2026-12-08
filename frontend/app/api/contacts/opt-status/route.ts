import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuth,
  hasPermission,
  getContactVisibilityCondition,
} from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user, tenant } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;
    const optStatus = searchParams.get('opt_in_status') || 'all';
    const search = (searchParams.get('search') || '').trim();
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const perPage = Math.min(100, Math.max(10, Number(searchParams.get('per_page') || 50)));
    const offset = (page - 1) * perPage;

    const tenantSettings = tenant?.settings || {};
    const allowPhoneSearch = tenantSettings.allow_phone_search !== false;
    const canSearchPhone = hasPermission(user, 'manage_contacts') || allowPhoneSearch;

    const visibility = await getContactVisibilityCondition(user, 'c');

    // Summary counts scoped to visible contacts
    const countsRow = await queryOne<any>(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN COALESCE(c.opt_in_status, 'opted_in') = 'opted_in' THEN 1 ELSE 0 END) as opted_in,
         SUM(CASE WHEN c.opt_in_status = 'opted_out' THEN 1 ELSE 0 END) as opted_out,
         SUM(CASE WHEN c.opt_in_status = 'pending' THEN 1 ELSE 0 END) as pending
       FROM contacts c
       WHERE c.tenant_id = ? AND ${visibility.sql}`,
      [user.tenant_id, ...visibility.params]
    );

    const whereClauses: string[] = ['c.tenant_id = ?'];
    const whereParams: any[] = [user.tenant_id];

    if (visibility.sql !== '1=1') {
      whereClauses.push(visibility.sql);
      whereParams.push(...visibility.params);
    }

    if (['opted_in', 'opted_out', 'pending'].includes(optStatus)) {
      whereClauses.push("COALESCE(c.opt_in_status, 'opted_in') = ?");
      whereParams.push(optStatus);
    }

    if (search) {
      if (canSearchPhone) {
        whereClauses.push(
          '(c.name LIKE ? OR c.phone LIKE ? OR c.company LIKE ? OR c.email LIKE ? OR c.opt_out_reason LIKE ?)'
        );
        whereParams.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
      } else {
        whereClauses.push(
          '(c.name LIKE ? OR c.company LIKE ? OR c.email LIKE ? OR c.opt_out_reason LIKE ?)'
        );
        whereParams.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
      }
    }

    const whereSql = whereClauses.join(' AND ');

    const filteredCountRow = await queryOne<{ total: number }>(
      `SELECT COUNT(*) as total FROM contacts c WHERE ${whereSql}`,
      whereParams
    );
    const filteredTotal = Number(filteredCountRow?.total || 0);

    const rows = await query<any>(
      `SELECT c.id, c.name, c.phone, c.email, c.company, c.status,
              COALESCE(c.opt_in_status, 'opted_in') as opt_in_status,
              c.opt_in_source, c.opt_in_updated_at, c.opt_out_reason,
              c.last_interaction_at, c.updated_at
       FROM contacts c
       WHERE ${whereSql}
       ORDER BY COALESCE(c.opt_in_updated_at, c.last_interaction_at, c.updated_at) DESC, c.id DESC
       LIMIT ? OFFSET ?`,
      [...whereParams, perPage, offset]
    );

    const data = rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: canSearchPhone ? r.phone : 'Protected',
      email: r.email,
      company: r.company,
      status: r.status,
      opt_in_status: r.opt_in_status || 'opted_in',
      opt_in_source: r.opt_in_source || 'Workspace Default',
      opt_in_updated_at: toIsoString(r.opt_in_updated_at),
      opt_out_reason: r.opt_out_reason || null,
      last_interaction_at: toIsoString(r.last_interaction_at),
    }));

    return NextResponse.json({
      data,
      total: filteredTotal,
      current_page: page,
      per_page: perPage,
      last_page: Math.max(1, Math.ceil(filteredTotal / perPage)),
      summary: {
        total: Number(countsRow?.total || 0),
        opted_in: Number(countsRow?.opted_in || 0),
        opted_out: Number(countsRow?.opted_out || 0),
        pending: Number(countsRow?.pending || 0),
      },
    });
  } catch (error: any) {
    console.error('Opt-status list error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!hasPermission(user, 'manage_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "manage_contacts" required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const contactIds: number[] = Array.isArray(body.contact_ids)
      ? body.contact_ids.map(Number).filter(Boolean)
      : [];
    const status = body.opt_in_status;
    const reason = typeof body.opt_out_reason === 'string' ? body.opt_out_reason.trim() : null;

    if (contactIds.length === 0) {
      return NextResponse.json({ message: 'Select at least one contact.' }, { status: 422 });
    }

    if (!['opted_in', 'opted_out', 'pending'].includes(status)) {
      return NextResponse.json({ message: 'Invalid opt-in status.' }, { status: 422 });
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const placeholders = contactIds.map(() => '?').join(',');
    const visibility = await getContactVisibilityCondition(user, 'contacts');

    await execute(
      `UPDATE contacts
       SET opt_in_status = ?,
           opt_in_source = ?,
           opt_in_updated_at = ?,
           opt_out_reason = ?,
           updated_at = ?
       WHERE tenant_id = ? AND id IN (${placeholders}) AND ${visibility.sql}`,
      [
        status,
        `Manual Bulk (${user.name})`,
        nowStr,
        status === 'opted_out' ? reason || 'Manually opted out by team' : null,
        nowStr,
        user.tenant_id,
        ...contactIds,
        ...visibility.params,
      ]
    );

    return NextResponse.json({
      success: true,
      updated_count: contactIds.length,
      opt_in_status: status,
    });
  } catch (error: any) {
    console.error('Bulk opt-status update error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
