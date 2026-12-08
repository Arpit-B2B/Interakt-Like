import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuth,
  requirePermission,
  hasPermission,
  isDepartmentScopedUser,
  isSystemAdmin,
  isLineManager,
} from '@/lib/server/auth';
import { query, queryOne, execute, withTransaction, toIsoString } from '@/lib/server/db';
import { isManagerExemptRole } from '@/lib/department';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    const adminUser = isSystemAdmin(user);
    const scopedUser = isDepartmentScopedUser(user);
    const lineManager = await isLineManager(user);

    if (
      !adminUser &&
      !lineManager &&
      (scopedUser || (!hasPermission(user, 'manage_roles') && !hasPermission(user, 'manage_team')))
    ) {
      return NextResponse.json(
        { message: 'Unauthorized. Role configuration is restricted to Admin or Manager users.' },
        { status: 403 }
      );
    }

    const roles = await query<any>(
      `SELECT r.*,
              (SELECT COUNT(DISTINCT ur.user_id)
               FROM user_roles ur
               JOIN users u ON u.id = ur.user_id
               WHERE ur.role_id = r.id AND u.tenant_id = ?) as user_count
       FROM roles r
       WHERE r.tenant_id = ? OR r.tenant_id IS NULL
       ORDER BY r.is_system DESC, r.id ASC`,
      [user.tenant_id, user.tenant_id]
    );

    const roleIds = roles.map((r) => r.id);
    let permsByRole: Record<number, string[]> = {};

    if (roleIds.length > 0) {
      const permRows = await query<any>(
        `SELECT rhp.role_id, p.name as permission_name
         FROM role_has_permissions rhp
         JOIN permissions p ON rhp.permission_id = p.id
         WHERE rhp.role_id IN (${roleIds.map(() => '?').join(',')})`,
        roleIds
      );
      for (const pr of permRows) {
        if (!permsByRole[pr.role_id]) permsByRole[pr.role_id] = [];
        permsByRole[pr.role_id].push(pr.permission_name);
      }
    }

    const result = roles
      .map((r) => ({
        id: r.id,
        tenant_id: r.tenant_id,
        name: r.name,
        display_name: r.display_name || r.name,
        description: r.description,
        is_system: Boolean(r.is_system),
        permissions: permsByRole[r.id] || [],
        user_count: Number(r.user_count || 0),
        created_at: toIsoString(r.created_at),
      }))
      .filter((r) => {
        if (adminUser) return true;
        if (r.name === 'System Admin') return false;
        if (scopedUser) {
          if (isManagerExemptRole(r.name)) return false;
          if (r.permissions.includes('manage_roles') || r.permissions.includes('manage_settings')) {
            return false;
          }
        }
        return true;
      });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Roles list error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authOrResponse = await requirePermission(request, 'manage_roles');
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user)) {
      return NextResponse.json(
        { message: 'Forbidden: Only Admin users can create custom roles.' },
        { status: 403 }
      );
    }
    const body = await request.json();
    const { name, display_name, description, permissions } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ errors: { name: ['Role name is required.'] } }, { status: 422 });
    }

    const cleanName = name.trim();

    // Check unique name for tenant
    const existing = await queryOne(
      'SELECT id FROM roles WHERE (tenant_id = ? OR tenant_id IS NULL) AND name = ?',
      [user.tenant_id, cleanName]
    );

    if (existing) {
      return NextResponse.json(
        { errors: { name: [`A role with the name "${cleanName}" already exists.`] } },
        { status: 422 }
      );
    }

    const rolePerms: string[] = Array.isArray(permissions) ? permissions : [];

    const newRoleId = await withTransaction(async (conn) => {
      const [res]: any = await conn.execute(
        `INSERT INTO roles (tenant_id, name, display_name, description, is_system)
         VALUES (?, ?, ?, ?, 0)`,
        [user.tenant_id, cleanName, display_name || cleanName, description ?? null]
      );
      const roleId = res.insertId;

      if (rolePerms.length > 0) {
        const [permRows]: any = await conn.query(
          `SELECT id, name FROM permissions WHERE name IN (${rolePerms.map(() => '?').join(',')})`,
          rolePerms
        );
        for (const p of permRows) {
          await conn.execute(
            'INSERT INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
            [roleId, p.id]
          );
        }
      }

      return roleId;
    });

    return NextResponse.json(
      {
        message: `Role "${cleanName}" created successfully`,
        data: {
          id: newRoleId,
          name: cleanName,
          display_name: display_name || cleanName,
          description: description ?? null,
          is_system: false,
          permissions: rolePerms,
          user_count: 0,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create role error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
