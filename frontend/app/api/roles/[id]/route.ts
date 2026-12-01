import { NextResponse } from 'next/server';
import { requirePermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { query, queryOne, execute, withTransaction, toIsoString } from '@/lib/server/db';

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requirePermission(request, 'manage_roles');
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user)) {
      return NextResponse.json(
        { message: 'Forbidden: Only Admin users can modify roles.' },
        { status: 403 }
      );
    }
    const roleId = Number(params.id);
    const body = await request.json();
    const { name, display_name, description, permissions } = body;

    const role = await queryOne<any>(
      'SELECT * FROM roles WHERE id = ? AND (tenant_id = ? OR tenant_id IS NULL)',
      [roleId, user.tenant_id]
    );

    if (!role) {
      return NextResponse.json({ message: 'Role not found.' }, { status: 404 });
    }

    const newPerms: string[] = Array.isArray(permissions) ? permissions : [];

    // Safeguard: System Admin must retain manage_roles permission
    if (role.name === 'System Admin' && !newPerms.includes('manage_roles')) {
      return NextResponse.json(
        {
          message:
            'Action blocked: The "System Admin" role must retain the "manage_roles" permission to prevent workspace lockout.',
        },
        { status: 422 }
      );
    }

    await withTransaction(async (conn) => {
      // Update role attributes
      if (name && !role.is_system) {
        await conn.execute(
          'UPDATE roles SET name = ?, display_name = ?, description = ? WHERE id = ?',
          [name.trim(), display_name || name.trim(), description !== undefined ? description : role.description, role.id]
        );
        // Also update users.role for all users with this role
        await conn.execute(
          `UPDATE users u
           JOIN user_roles ur ON u.id = ur.user_id
           SET u.role = ?
           WHERE ur.role_id = ?`,
          [name.trim(), role.id]
        );
      } else {
        await conn.execute(
          'UPDATE roles SET display_name = ?, description = ? WHERE id = ?',
          [display_name || role.display_name, description !== undefined ? description : role.description, role.id]
        );
      }

      // Update permissions if provided
      if (Array.isArray(permissions)) {
        await conn.execute('DELETE FROM role_has_permissions WHERE role_id = ?', [role.id]);

        if (newPerms.length > 0) {
          const [permRows]: any = await conn.query(
            `SELECT id, name FROM permissions WHERE name IN (${newPerms.map(() => '?').join(',')})`,
            newPerms
          );
          for (const p of permRows) {
            await conn.execute(
              'INSERT INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
              [role.id, p.id]
            );
          }
        }
      }
    });

    const updated = await queryOne<any>('SELECT * FROM roles WHERE id = ?', [role.id]);
    const permRows = await query<any>(
      `SELECT p.name
       FROM permissions p
       JOIN role_has_permissions rhp ON p.id = rhp.permission_id
       WHERE rhp.role_id = ?`,
      [role.id]
    );

    return NextResponse.json({
      message: `Role "${updated.name}" updated successfully. All assigned users now have updated permissions.`,
      data: {
        id: updated.id,
        name: updated.name,
        display_name: updated.display_name,
        description: updated.description,
        is_system: Boolean(updated.is_system),
        permissions: permRows.map((p) => p.name),
      },
    });
  } catch (error: any) {
    console.error('Update role error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requirePermission(request, 'manage_roles');
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user)) {
      return NextResponse.json(
        { message: 'Forbidden: Only Admin users can delete roles.' },
        { status: 403 }
      );
    }
    const roleId = Number(params.id);

    const role = await queryOne<any>(
      'SELECT * FROM roles WHERE id = ? AND (tenant_id = ? OR tenant_id IS NULL)',
      [roleId, user.tenant_id]
    );

    if (!role) {
      return NextResponse.json({ message: 'Role not found.' }, { status: 404 });
    }

    // Safeguard: Cannot delete system roles
    if (role.is_system || role.name === 'System Admin') {
      return NextResponse.json(
        { message: 'Protected system roles like "System Admin" cannot be deleted.' },
        { status: 422 }
      );
    }

    // Check if any users are assigned to this role
    const countRow = await queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM user_roles WHERE role_id = ?',
      [role.id]
    );

    if ((countRow?.count || 0) > 0) {
      return NextResponse.json(
        {
          message: `Cannot delete role "${role.name}": ${countRow?.count} user(s) are currently assigned to it. Please reassign those users to another role first.`,
        },
        { status: 422 }
      );
    }

    await withTransaction(async (conn) => {
      await conn.execute('DELETE FROM role_has_permissions WHERE role_id = ?', [role.id]);
      await conn.execute('DELETE FROM roles WHERE id = ?', [role.id]);
    });

    return NextResponse.json({
      message: `Role "${role.name}" deleted successfully.`,
    });
  } catch (error: any) {
    console.error('Delete role error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
