import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuth,
  hasPermission,
  getContactVisibilityCondition,
  resolveManagerFilterUserIds,
  resolveAllowedContactOwnerId,
  userCanManageGroups,
} from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';
import { normalizePhone, findExistingContactByPhone } from '@/lib/server/contacts';
import { toUtcSqlDatetime } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user, tenant } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;

    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const perPage = 20;
    const offset = (page - 1) * perPage;

    const search = searchParams.get('search');
    const status = searchParams.get('status');
    const optInStatus = searchParams.get('opt_in_status');
    const leadCategory = searchParams.get('lead_category');
    const groupId = searchParams.get('group_id');
    const managerIdParam = searchParams.get('manager_id');
    const ownerIdParam = searchParams.get('owner_id');

    const tenantSettings = tenant?.settings || {};
    const allowPhoneSearch = tenantSettings.allow_phone_search !== false;
    const canSearchPhone = hasPermission(user, 'manage_contacts') || allowPhoneSearch;

    const filterScope = await resolveManagerFilterUserIds(user, managerIdParam);
    if (!filterScope.authorized) {
      return NextResponse.json({
        data: [],
        current_page: page,
        per_page: perPage,
        total: 0,
        last_page: 1,
      });
    }

    const whereClauses: string[] = ['c.tenant_id = ?'];
    const whereParams: any[] = [user.tenant_id];

    const visibility = await getContactVisibilityCondition(user, 'c', filterScope.userIds);
    if (visibility.sql !== '1=1') {
      whereClauses.push(visibility.sql);
      whereParams.push(...visibility.params);
    }

    if (ownerIdParam && Number(ownerIdParam) > 0) {
      whereClauses.push('c.owner_id = ?');
      whereParams.push(Number(ownerIdParam));
    }

    if (groupId && userCanManageGroups(user)) {
      whereClauses.push('EXISTS (SELECT 1 FROM contact_group_members cgm WHERE cgm.contact_id = c.id AND cgm.group_id = ?)');
      whereParams.push(groupId);
    }

    if (search) {
      if (canSearchPhone) {
        whereClauses.push('(c.name LIKE ? OR c.email LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)');
        whereParams.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
      } else {
        whereClauses.push('(c.name LIKE ? OR c.email LIKE ? OR c.company LIKE ?)');
        whereParams.push(`%${search}%`, `%${search}%`, `%${search}%`);
      }
    }

    if (status) {
      whereClauses.push('c.status = ?');
      whereParams.push(status);
    }

    if (leadCategory) {
      whereClauses.push('c.lead_category = ?');
      whereParams.push(leadCategory);
    }

    if (optInStatus && ['opted_in', 'opted_out', 'pending'].includes(optInStatus)) {
      whereClauses.push("COALESCE(c.opt_in_status, 'opted_in') = ?");
      whereParams.push(optInStatus);
    }

    const whereSql = whereClauses.join(' AND ');

    const countRow = await queryOne<{ total: number }>(
      `SELECT COUNT(*) as total FROM contacts c WHERE ${whereSql}`,
      whereParams
    );
    const total = countRow?.total || 0;
    const lastPage = Math.max(1, Math.ceil(total / perPage));

    const contacts = await query<any>(
      `SELECT c.*, u.id as u_id, u.name as u_name, cu.id as cu_id, cu.name as cu_name
       FROM contacts c
       LEFT JOIN users u ON c.owner_id = u.id
       LEFT JOIN users cu ON c.created_by = cu.id
       WHERE ${whereSql}
       ORDER BY c.last_interaction_at DESC
       LIMIT ? OFFSET ?`,
      [...whereParams, perPage, offset]
    );

    const contactIds = contacts.map((c) => c.id);
    let tagsByContact: Record<number, any[]> = {};
    let groupsByContact: Record<number, any[]> = {};
    if (contactIds.length > 0) {
      const tagRows = await query<any>(
        `SELECT ct.contact_id, t.id, t.name, t.color
         FROM contact_tags ct
         JOIN tags t ON ct.tag_id = t.id
         WHERE ct.contact_id IN (${contactIds.map(() => '?').join(',')})`,
        contactIds
      );
      for (const tr of tagRows) {
        if (!tagsByContact[tr.contact_id]) tagsByContact[tr.contact_id] = [];
        tagsByContact[tr.contact_id].push({ id: tr.id, name: tr.name, color: tr.color });
      }

      if (userCanManageGroups(user)) {
        const groupRows = await query<any>(
          `SELECT cgm.contact_id, cg.id, cg.name, cg.color
           FROM contact_group_members cgm
           JOIN contact_groups cg ON cgm.group_id = cg.id
           WHERE cgm.contact_id IN (${contactIds.map(() => '?').join(',')})`,
          contactIds
        );
        for (const gr of groupRows) {
          if (!groupsByContact[gr.contact_id]) groupsByContact[gr.contact_id] = [];
          groupsByContact[gr.contact_id].push({ id: gr.id, name: gr.name, color: gr.color });
        }
      }
    }

    const data = contacts.map((c) => ({
      id: c.id,
      tenant_id: c.tenant_id,
      owner_id: c.owner_id,
      created_by: c.created_by ?? null,
      name: c.name,
      phone: c.phone,
      email: c.email,
      company: c.company,
      location: c.location,
      status: c.status,
      lead_score: c.lead_score,
      lead_category: c.lead_category,
      source: c.source,
      opt_in_status: c.opt_in_status || 'opted_in',
      opt_in_source: c.opt_in_source || null,
      opt_in_updated_at: toIsoString(c.opt_in_updated_at),
      opt_out_reason: c.opt_out_reason || null,
      last_interaction_at: toIsoString(c.last_interaction_at),
      tags: tagsByContact[c.id] || [],
      groups: groupsByContact[c.id] || [],
      owner: c.u_id ? { id: c.u_id, name: c.u_name } : null,
      creator: c.cu_id ? { id: c.cu_id, name: c.cu_name } : null,
    }));

    return NextResponse.json({
      data,
      current_page: page,
      per_page: perPage,
      total,
      last_page: lastPage,
    });
  } catch (error: any) {
    console.error('Contacts index error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!hasPermission(user, 'manage_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "manage_contacts" required to create contacts.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { name, phone, email, company, location, status, owner_id, tag_ids, group_ids, group_id } = body;

    if (!name || !phone) {
      return NextResponse.json(
        { errors: { name: ['Name and phone number are required.'] } },
        { status: 422 }
      );
    }

    // 1. Normalize phone to canonical E.164 (+91... or international)
    const phoneNorm = normalizePhone(phone);
    if (!phoneNorm.valid) {
      return NextResponse.json(
        { errors: { phone: [phoneNorm.error || 'Invalid phone number format.'] } },
        { status: 422 }
      );
    }
    const normalizedPhone = phoneNorm.formatted;

    // 2. Strict tenant-wide duplicate prevention:
    // Regardless of user window visibility or chat assignment, a phone number
    // can ONLY exist once per tenant.
    const existing = await findExistingContactByPhone(user.tenant_id, normalizedPhone);
    if (existing) {
      return NextResponse.json(
        {
          message: `A contact with phone number "${existing.phone}" already exists in your workspace (${existing.name}). Duplicate contacts are not permitted.`,
          error_code: 'DUPLICATE_CONTACT',
          duplicate_contact: {
            id: existing.id,
            name: existing.name,
            phone: existing.phone,
            company: existing.company,
            owner_name: existing.owner_name || 'Unassigned',
          },
        },
        { status: 409 }
      );
    }

    const nowStr = toUtcSqlDatetime();
    const ownerResolution = await resolveAllowedContactOwnerId(user, owner_id, user.id);
    if (ownerResolution.error) {
      return NextResponse.json(
        { message: ownerResolution.error },
        { status: ownerResolution.status || 422 }
      );
    }
    const resolvedOwnerId = ownerResolution.ownerId;

    let res;
    try {
      res = await execute(
        `INSERT INTO contacts (tenant_id, owner_id, created_by, name, phone, email, company, location, status, lead_score, lead_category, last_interaction_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 15, 'warm', ?, ?, ?)`,
        [
          user.tenant_id,
          resolvedOwnerId,
          user.id,
          name,
          normalizedPhone,
          email ?? null,
          company ?? null,
          location ?? null,
          status ?? 'lead',
          nowStr,
          nowStr,
          nowStr,
        ]
      );
    } catch (insertErr: any) {
      if (insertErr.code === 'ER_DUP_ENTRY' || insertErr.message?.includes('unique_tenant_phone')) {
        const dup = await findExistingContactByPhone(user.tenant_id, normalizedPhone);
        return NextResponse.json(
          {
            message: `A contact with phone number "${normalizedPhone}" already exists in your workspace (${dup?.name || 'Existing Contact'}). Duplicate contacts are not permitted.`,
            error_code: 'DUPLICATE_CONTACT',
            duplicate_contact: dup || { phone: normalizedPhone },
          },
          { status: 409 }
        );
      }
      throw insertErr;
    }

    const contactId = res.insertId;

    if (Array.isArray(tag_ids) && tag_ids.length > 0) {
      for (const tid of tag_ids) {
        await execute(
          'INSERT INTO contact_tags (tenant_id, contact_id, tag_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [user.tenant_id, contactId, tid, nowStr, nowStr]
        );
      }
    }

    // Attach to contact groups
    const resolvedGroupIds: number[] = Array.isArray(group_ids)
      ? group_ids
      : group_id
      ? [group_id]
      : [];
    if (resolvedGroupIds.length > 0) {
      for (const gid of resolvedGroupIds) {
        await execute(
          'INSERT IGNORE INTO contact_group_members (tenant_id, group_id, contact_id, created_at) VALUES (?, ?, ?, NOW())',
          [user.tenant_id, gid, contactId]
        );
      }
    }

    const tags = Array.isArray(tag_ids) && tag_ids.length > 0
      ? await query<any>(`SELECT id, name, color FROM tags WHERE id IN (${tag_ids.map(() => '?').join(',')})`, tag_ids)
      : [];

    return NextResponse.json(
      {
        message: 'Contact created',
        data: {
          id: contactId,
          tenant_id: user.tenant_id,
          name,
          phone,
          email,
          company,
          location,
          status: status ?? 'lead',
          lead_score: 15,
          lead_category: 'warm',
          tags,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create contact error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
