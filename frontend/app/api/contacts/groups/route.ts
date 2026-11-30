import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get('search');

    let sql = `
      SELECT cg.id, cg.tenant_id, cg.name, cg.description, cg.color,
             cg.created_at, cg.updated_at,
             COUNT(cgm.id) as member_count
      FROM contact_groups cg
      LEFT JOIN contact_group_members cgm ON cg.id = cgm.group_id
      WHERE cg.tenant_id = ?
    `;
    const params: any[] = [user.tenant_id];

    if (search) {
      sql += ' AND (cg.name LIKE ? OR cg.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    sql += ' GROUP BY cg.id ORDER BY cg.name ASC';

    const groups = await query<any>(sql, params);

    // Fetch sample preview members for each group
    const groupsWithPreviews = await Promise.all(
      groups.map(async (grp) => {
        const sampleMembers = await query<any>(
          `SELECT c.id, c.name, c.phone, c.company
           FROM contact_group_members cgm
           JOIN contacts c ON cgm.contact_id = c.id
           WHERE cgm.group_id = ? AND c.tenant_id = ?
           LIMIT 4`,
          [grp.id, user.tenant_id]
        );

        return {
          id: grp.id,
          tenant_id: grp.tenant_id,
          name: grp.name,
          description: grp.description || '',
          color: grp.color || '#10B981',
          member_count: Number(grp.member_count) || 0,
          sample_members: sampleMembers,
          created_at: toIsoString(grp.created_at),
          updated_at: toIsoString(grp.updated_at),
        };
      })
    );

    return NextResponse.json({
      groups: groupsWithPreviews,
      total: groupsWithPreviews.length,
    });
  } catch (error: any) {
    console.error('Fetch contact groups error:', error);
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
    const body = await request.json();
    const { name, description, color, contact_ids } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json(
        { errors: { name: ['Group name is required.'] } },
        { status: 422 }
      );
    }

    const cleanName = name.trim();
    const cleanColor = color || '#10B981';
    const cleanDesc = description ? description.trim() : null;

    // Check duplicate group name within tenant
    const existing = await queryOne<any>(
      'SELECT id FROM contact_groups WHERE tenant_id = ? AND LOWER(name) = LOWER(?)',
      [user.tenant_id, cleanName]
    );

    if (existing) {
      return NextResponse.json(
        { errors: { name: ['A contact group with this name already exists.'] } },
        { status: 422 }
      );
    }

    const res = await execute(
      `INSERT INTO contact_groups (tenant_id, name, description, color, created_at, updated_at)
       VALUES (?, ?, ?, ?, NOW(), NOW())`,
      [user.tenant_id, cleanName, cleanDesc, cleanColor]
    );

    const groupId = res.insertId;

    // Attach initial contact IDs if provided
    let addedCount = 0;
    if (Array.isArray(contact_ids) && contact_ids.length > 0) {
      const validContacts = await query<{ id: number }>(
        `SELECT id FROM contacts WHERE tenant_id = ? AND id IN (${contact_ids.map(() => '?').join(',')})`,
        [user.tenant_id, ...contact_ids]
      );

      for (const c of validContacts) {
        await execute(
          `INSERT IGNORE INTO contact_group_members (tenant_id, group_id, contact_id, created_at)
           VALUES (?, ?, ?, NOW())`,
          [user.tenant_id, groupId, c.id]
        );
        addedCount++;
      }
    }

    const newGroup = await queryOne<any>(
      'SELECT * FROM contact_groups WHERE id = ?',
      [groupId]
    );

    return NextResponse.json(
      {
        message: 'Contact group created successfully.',
        group: {
          id: newGroup.id,
          tenant_id: newGroup.tenant_id,
          name: newGroup.name,
          description: newGroup.description || '',
          color: newGroup.color || '#10B981',
          member_count: addedCount,
          created_at: toIsoString(newGroup.created_at),
          updated_at: toIsoString(newGroup.updated_at),
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create contact group error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
