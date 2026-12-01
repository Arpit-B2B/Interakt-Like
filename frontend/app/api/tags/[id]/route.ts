import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/server/auth';
import { queryOne, execute, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!hasPermission(user, 'manage_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "manage_contacts" required to update tags.' },
        { status: 403 }
      );
    }

    const tagId = Number(params.id);
    const existing = await queryOne<any>(
      'SELECT * FROM tags WHERE id = ? AND tenant_id = ? LIMIT 1',
      [tagId, user.tenant_id]
    );

    if (!existing) {
      return NextResponse.json({ message: 'Tag not found.' }, { status: 404 });
    }

    const body = await request.json();
    const cleanName = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : existing.name;
    const cleanColor = typeof body.color === 'string' && body.color.trim() ? body.color.trim() : existing.color;

    const dup = await queryOne<any>(
      'SELECT id FROM tags WHERE tenant_id = ? AND LOWER(name) = LOWER(?) AND id != ? LIMIT 1',
      [user.tenant_id, cleanName, tagId]
    );
    if (dup) {
      return NextResponse.json(
        { errors: { name: ['Another tag with this name already exists.'] } },
        { status: 422 }
      );
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await execute(
      'UPDATE tags SET name = ?, color = ?, updated_at = ? WHERE id = ? AND tenant_id = ?',
      [cleanName, cleanColor, nowStr, tagId, user.tenant_id]
    );

    const updated = await queryOne<any>('SELECT * FROM tags WHERE id = ?', [tagId]);

    return NextResponse.json({
      message: 'Tag updated successfully',
      tag: {
        ...updated,
        created_at: toIsoString(updated.created_at),
        updated_at: toIsoString(updated.updated_at),
      },
    });
  } catch (error: any) {
    console.error('Update tag error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!hasPermission(user, 'manage_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "manage_contacts" required to delete tags.' },
        { status: 403 }
      );
    }

    const tagId = Number(params.id);
    const existing = await queryOne<any>(
      'SELECT id, name FROM tags WHERE id = ? AND tenant_id = ? LIMIT 1',
      [tagId, user.tenant_id]
    );

    if (!existing) {
      return NextResponse.json({ message: 'Tag not found.' }, { status: 404 });
    }

    await execute('DELETE FROM contact_tags WHERE tag_id = ? AND tenant_id = ?', [tagId, user.tenant_id]);
    await execute('DELETE FROM tags WHERE id = ? AND tenant_id = ?', [tagId, user.tenant_id]);

    return NextResponse.json({ message: `Tag "${existing.name}" deleted successfully.` });
  } catch (error: any) {
    console.error('Delete tag error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
