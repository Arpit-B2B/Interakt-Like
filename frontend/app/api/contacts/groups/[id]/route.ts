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
      'SELECT * FROM contact_groups WHERE id = ? AND tenant_id = ?',
      [groupId, user.tenant_id]
    );

    if (!group) {
      return NextResponse.json({ message: 'Contact group not found.' }, { status: 404 });
    }

    const visibility = await getContactVisibilityCondition(user, 'c');

    // Fetch members with contact details (scoped to visible contacts)
    const members = await query<any>(
      `SELECT c.id, c.name, c.phone, c.email, c.company, c.location,
              c.lead_score, c.lead_category, cgm.created_at as joined_at
       FROM contact_group_members cgm
       JOIN contacts c ON cgm.contact_id = c.id
       WHERE cgm.group_id = ? AND c.tenant_id = ? AND ${visibility.sql}
       ORDER BY cgm.created_at DESC`,
      [groupId, user.tenant_id, ...visibility.params]
    );

    return NextResponse.json({
      group: {
        id: group.id,
        tenant_id: group.tenant_id,
        name: group.name,
        description: group.description || '',
        color: group.color || '#10B981',
        member_count: members.length,
        created_at: toIsoString(group.created_at),
        updated_at: toIsoString(group.updated_at),
      },
      members: members.map((m) => ({
        ...m,
        joined_at: toIsoString(m.joined_at),
      })),
    });
  } catch (error: any) {
    console.error('Fetch contact group detail error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(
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
    const { name, description, color } = body;

    const group = await queryOne<any>(
      'SELECT * FROM contact_groups WHERE id = ? AND tenant_id = ?',
      [groupId, user.tenant_id]
    );

    if (!group) {
      return NextResponse.json({ message: 'Contact group not found.' }, { status: 404 });
    }

    if (name) {
      const cleanName = name.trim();
      const existing = await queryOne<any>(
        'SELECT id FROM contact_groups WHERE tenant_id = ? AND LOWER(name) = LOWER(?) AND id != ?',
        [user.tenant_id, cleanName, groupId]
      );
      if (existing) {
        return NextResponse.json(
          { errors: { name: ['Another group with this name already exists.'] } },
          { status: 422 }
        );
      }
    }

    const newName = name !== undefined ? name.trim() : group.name;
    const newDesc = description !== undefined ? description : group.description;
    const newColor = color !== undefined ? color : group.color;

    await execute(
      `UPDATE contact_groups
       SET name = ?, description = ?, color = ?, updated_at = NOW()
       WHERE id = ? AND tenant_id = ?`,
      [newName, newDesc, newColor, groupId, user.tenant_id]
    );

    const updated = await queryOne<any>(
      'SELECT * FROM contact_groups WHERE id = ?',
      [groupId]
    );

    const countRow = await queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM contact_group_members WHERE group_id = ?',
      [groupId]
    );

    return NextResponse.json({
      message: 'Contact group updated successfully.',
      group: {
        id: updated.id,
        tenant_id: updated.tenant_id,
        name: updated.name,
        description: updated.description || '',
        color: updated.color || '#10B981',
        member_count: countRow?.count || 0,
        created_at: toIsoString(updated.created_at),
        updated_at: toIsoString(updated.updated_at),
      },
    });
  } catch (error: any) {
    console.error('Update contact group error:', error);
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

    const group = await queryOne<any>(
      'SELECT * FROM contact_groups WHERE id = ? AND tenant_id = ?',
      [groupId, user.tenant_id]
    );

    if (!group) {
      return NextResponse.json({ message: 'Contact group not found.' }, { status: 404 });
    }

    // Delete members association and group
    await execute('DELETE FROM contact_group_members WHERE group_id = ?', [groupId]);
    await execute('DELETE FROM contact_groups WHERE id = ? AND tenant_id = ?', [groupId, user.tenant_id]);

    return NextResponse.json({
      message: `Group "${group.name}" deleted successfully.`,
    });
  } catch (error: any) {
    console.error('Delete contact group error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
