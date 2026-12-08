import { NextRequest, NextResponse } from 'next/server';
import { requireGroupAccess, getContactVisibilityCondition } from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireGroupAccess(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const groupId = Number(params.id);

    const group = await queryOne<any>(
      'SELECT id, name FROM contact_groups WHERE id = ? AND tenant_id = ?',
      [groupId, user.tenant_id]
    );

    if (!group) {
      return NextResponse.json({ message: 'Contact group not found.' }, { status: 404 });
    }

    const visibility = await getContactVisibilityCondition(user, 'c');

    const members = await query<any>(
      `SELECT c.id, c.name, c.phone, c.email, c.company, c.location,
              cgm.created_at as joined_at
       FROM contact_group_members cgm
       JOIN contacts c ON cgm.contact_id = c.id
       WHERE cgm.group_id = ? AND c.tenant_id = ? AND ${visibility.sql}
       ORDER BY c.name ASC`,
      [groupId, user.tenant_id, ...visibility.params]
    );

    return NextResponse.json({
      group_id: groupId,
      group_name: group.name,
      contacts: members.map((m) => ({
        ...m,
        joined_at: toIsoString(m.joined_at),
      })),
      total: members.length,
    });
  } catch (error: any) {
    console.error('Fetch group contacts error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireGroupAccess(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const groupId = Number(params.id);
    const body = await request.json();
    const contactIds: number[] = Array.isArray(body.contact_ids)
      ? body.contact_ids
      : body.contact_id
      ? [body.contact_id]
      : [];

    if (contactIds.length === 0) {
      return NextResponse.json(
        { errors: { contact_ids: ['At least one contact ID is required.'] } },
        { status: 422 }
      );
    }

    const group = await queryOne<any>(
      'SELECT id, name FROM contact_groups WHERE id = ? AND tenant_id = ?',
      [groupId, user.tenant_id]
    );

    if (!group) {
      return NextResponse.json({ message: 'Contact group not found.' }, { status: 404 });
    }

    // Verify contacts belong to the same tenant and are visible to the user
    const visibility = await getContactVisibilityCondition(user, 'c');
    const validContacts = await query<{ id: number }>(
      `SELECT c.id FROM contacts c WHERE c.tenant_id = ? AND c.id IN (${contactIds.map(() => '?').join(',')}) AND ${visibility.sql}`,
      [user.tenant_id, ...contactIds, ...visibility.params]
    );

    let addedCount = 0;
    for (const c of validContacts) {
      const res = await execute(
        `INSERT IGNORE INTO contact_group_members (tenant_id, group_id, contact_id, created_at)
         VALUES (?, ?, ?, NOW())`,
        [user.tenant_id, groupId, c.id]
      );
      if (res.affectedRows > 0) {
        addedCount++;
      }
    }

    const countRow = await queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM contact_group_members WHERE group_id = ?',
      [groupId]
    );

    return NextResponse.json({
      message: `${addedCount} contact(s) added to group "${group.name}".`,
      added_count: addedCount,
      total_members: countRow?.count || 0,
    });
  } catch (error: any) {
    console.error('Add contacts to group error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireGroupAccess(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const groupId = Number(params.id);
    const body = await request.json();
    const contactIds: number[] = Array.isArray(body.contact_ids)
      ? body.contact_ids
      : body.contact_id
      ? [body.contact_id]
      : [];

    if (contactIds.length === 0) {
      return NextResponse.json(
        { errors: { contact_ids: ['At least one contact ID is required.'] } },
        { status: 422 }
      );
    }

    const group = await queryOne<any>(
      'SELECT id, name FROM contact_groups WHERE id = ? AND tenant_id = ?',
      [groupId, user.tenant_id]
    );

    if (!group) {
      return NextResponse.json({ message: 'Contact group not found.' }, { status: 404 });
    }

    const res = await execute(
      `DELETE FROM contact_group_members
       WHERE group_id = ? AND contact_id IN (${contactIds.map(() => '?').join(',')})`,
      [groupId, ...contactIds]
    );

    const countRow = await queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM contact_group_members WHERE group_id = ?',
      [groupId]
    );

    return NextResponse.json({
      message: `${res.affectedRows} contact(s) removed from group "${group.name}".`,
      removed_count: res.affectedRows,
      total_members: countRow?.count || 0,
    });
  } catch (error: any) {
    console.error('Remove contacts from group error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
