import { NextResponse } from 'next/server';
import { requirePermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { queryOne, withTransaction } from '@/lib/server/db';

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
        { message: 'Forbidden: Only Admin users can update member role permissions.' },
        { status: 403 }
      );
    }
    const targetUserId = Number(params.id);
    const body = await request.json();
    const { permissions } = body;

    const targetUser = await queryOne<any>(
      `SELECT u.*, ur.role_id as ur_role_id, r.name as role_name
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON (ur.role_id = r.id OR u.role_id = r.id)
       WHERE u.id = ? AND u.tenant_id = ?`,
      [targetUserId, user.tenant_id]
    );

    if (!targetUser) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 });
    }

    const roleId = targetUser.ur_role_id || targetUser.role_id;
    if (!roleId) {
      return NextResponse.json(
        { message: 'Permissions are assigned through roles. Please assign this user to a role first.' },
        { status: 422 }
      );
    }

    // Role-based permission update: updates the role assigned to this user
    const newPerms: string[] = Array.isArray(permissions) ? permissions : [];

    // Safeguard: System Admin must retain manage_roles
    if (targetUser.role_name === 'System Admin' && !newPerms.includes('manage_roles')) {
      return NextResponse.json(
        { message: 'The System Admin role must retain the "manage_roles" permission.' },
        { status: 422 }
      );
    }

    await withTransaction(async (conn) => {
      await conn.execute('DELETE FROM role_has_permissions WHERE role_id = ?', [roleId]);

      if (newPerms.length > 0) {
        const [permRows]: any = await conn.query(
          `SELECT id, name FROM permissions WHERE name IN (${newPerms.map(() => '?').join(',')})`,
          newPerms
        );
        for (const p of permRows) {
          await conn.execute(
            'INSERT INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
            [roleId, p.id]
          );
        }
      }
    });

    return NextResponse.json({
      message: `Updated permissions for role "${targetUser.role_name}". All users with this role now have updated access.`,
      data: {
        id: targetUser.id,
        role: targetUser.role_name,
        permissions: newPerms,
      },
    });
  } catch (error: any) {
    console.error('Update user role permissions error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
