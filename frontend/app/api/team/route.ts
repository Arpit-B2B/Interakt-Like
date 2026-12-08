import { NextResponse } from 'next/server';
import {
  requireAuth,
  hasPermission,
  hashPassword,
  ensureSystemAdminAvailable,
  isDepartmentScopedUser,
  isSystemAdmin,
  getManagedScope,
  resolveManagerFilterUserIds,
  resolveValidatedManagerId,
} from '@/lib/server/auth';
import { ensureDefaultDepartments, resolveUserDepartmentId } from '@/lib/server/departments';
import { query, queryOne, execute, withTransaction, parseJson, toIsoString } from '@/lib/server/db';
import { SYSTEM_PERMISSIONS } from '@/lib/server/permissions';
import { roleRequiresManager, isManagerExemptRole } from '@/lib/department';
import { toUtcSqlDatetime } from '@/lib/timezone';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    await ensureDefaultDepartments(user.tenant_id);
    const { searchParams } = new URL(request.url);
    const managerIdParam = searchParams.get('manager_id');

    const scopedUser = isDepartmentScopedUser(user);
    const adminUser = isSystemAdmin(user);
    const scope = await getManagedScope(user);
    const deptTeamId = scopedUser ? await resolveUserDepartmentId(user) : null;
    const managerFilter = await resolveManagerFilterUserIds(user, managerIdParam);

    let usersWhereSql = 'u.tenant_id = ?';
    const usersParams: any[] = [user.tenant_id];

    if (!managerFilter.authorized) {
      usersWhereSql += ' AND 1=0';
    } else if (managerFilter.userIds !== null && (managerIdParam && managerIdParam !== 'all')) {
      if (managerFilter.userIds.length === 0) {
        usersWhereSql += ' AND 1=0';
      } else {
        usersWhereSql += ` AND u.id IN (${managerFilter.userIds.map(() => '?').join(',')})`;
        usersParams.push(...managerFilter.userIds);
      }
    } else if (!adminUser) {
      if (scope.isManager && scope.visibleUserIds && scope.visibleUserIds.length > 0) {
        if (scopedUser) {
          usersWhereSql += ` AND u.id IN (${scope.visibleUserIds.map(() => '?').join(',')})`;
          usersParams.push(...scope.visibleUserIds);
        } else {
          // Operations Head views all non-System-Admin users across teams
          usersWhereSql += " AND LOWER(COALESCE(primary_role.name, r.name, u.role)) != 'system admin'";
        }
      } else if (scopedUser) {
        if (deptTeamId) {
          usersWhereSql += " AND u.team_id = ? AND LOWER(COALESCE(primary_role.name, r.name, u.role)) != 'system admin'";
          usersParams.push(deptTeamId);
        } else {
          usersWhereSql += ' AND u.id = ?';
          usersParams.push(user.id);
        }
      }
    }

    // The response exposes one primary role per user. Prefer a valid direct
    // role; for legacy users without one, choose a valid pivot role deterministically.
    // Keep all pivot permissions in the separate permission query below.
    const users = await query<any>(
      `SELECT u.id, u.tenant_id, u.team_id, u.manager_id, u.role_id, u.name, u.email, u.role, u.status,
              COALESCE(u.can_send_campaigns, 1) as can_send_campaigns,
              u.phone, u.avatar, u.created_at,
              tm.id as tm_id, tm.name as tm_name, tm.leader_id as tm_leader_id,
              mgr.id as mgr_id, mgr.name as mgr_name, mgr.email as mgr_email, mgr.role as mgr_role,
              r.id as r_role_id, r.name as r_role_name, r.display_name as r_role_display
       FROM users u
       LEFT JOIN teams tm ON u.team_id = tm.id AND tm.tenant_id = u.tenant_id
       LEFT JOIN users mgr ON u.manager_id = mgr.id AND mgr.tenant_id = u.tenant_id
       LEFT JOIN roles primary_role ON primary_role.id = u.role_id
         AND (primary_role.tenant_id = u.tenant_id OR primary_role.tenant_id IS NULL)
       LEFT JOIN roles r ON r.id = COALESCE(
         primary_role.id,
         (SELECT MIN(ur.role_id)
          FROM user_roles ur
          JOIN roles assigned_role ON assigned_role.id = ur.role_id
          WHERE ur.user_id = u.id
            AND (assigned_role.tenant_id = u.tenant_id OR assigned_role.tenant_id IS NULL))
       )
       WHERE ${usersWhereSql}`,
      usersParams
    );

    const userIds = users.map((u) => u.id);
    let permsByUserId: Record<number, string[]> = {};

    if (userIds.length > 0) {
      const userPermRows = await query<any>(
        `SELECT ur.user_id, p.name as permission_name
         FROM user_roles ur
         JOIN role_has_permissions rhp ON ur.role_id = rhp.role_id
         JOIN permissions p ON rhp.permission_id = p.id
         WHERE ur.user_id IN (${userIds.map(() => '?').join(',')})`,
        userIds
      );
      for (const up of userPermRows) {
        if (!permsByUserId[up.user_id]) permsByUserId[up.user_id] = [];
        permsByUserId[up.user_id].push(up.permission_name);
      }
    }

    const teams = await query<any>(
      `SELECT t.*, u.id as leader_id, u.name as leader_name, u.email as leader_email, u.avatar as leader_avatar
       FROM teams t
       LEFT JOIN users u ON t.leader_id = u.id
       WHERE t.tenant_id = ? ${scopedUser ? (deptTeamId ? 'AND t.id = ?' : 'AND 1=0') : ''}`,
      scopedUser && deptTeamId ? [user.tenant_id, deptTeamId] : [user.tenant_id]
    );

    const teamIds = teams.map((t) => t.id);
    let membersByTeam: Record<number, any[]> = {};
    if (teamIds.length > 0) {
      const members = await query<any>(
        `SELECT id, team_id, name, email, role, avatar, phone
         FROM users
         WHERE tenant_id = ? AND team_id IN (${teamIds.map(() => '?').join(',')})`,
        [user.tenant_id, ...teamIds]
      );
      for (const m of members) {
        if (!membersByTeam[m.team_id]) membersByTeam[m.team_id] = [];
        membersByTeam[m.team_id].push(m);
      }
    }

    // Led teams for each user
    const ledTeams = await query<any>(
      'SELECT id, name, leader_id FROM teams WHERE tenant_id = ? AND leader_id IS NOT NULL',
      [user.tenant_id]
    );
    let ledByUserId: Record<number, any[]> = {};
    for (const lt of ledTeams) {
      if (!ledByUserId[lt.leader_id]) ledByUserId[lt.leader_id] = [];
      ledByUserId[lt.leader_id].push({ id: lt.id, name: lt.name, leader_id: lt.leader_id });
    }

    // Fetch all roles with their permissions for this tenant
    const roles = await query<any>(
      `SELECT r.*,
              (SELECT COUNT(DISTINCT ur.user_id)
               FROM user_roles ur
               JOIN users member ON member.id = ur.user_id
               WHERE ur.role_id = r.id AND member.tenant_id = ?) as user_count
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

    const formattedRoles = roles.map((r) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      name: r.name,
      display_name: r.display_name || r.name,
      description: r.description,
      is_system: Boolean(r.is_system),
      permissions: permsByRole[r.id] || [],
      user_count: Number(r.user_count || 0),
    }));

    const formattedUsers = users.map((u) => {
      const userPerms = permsByUserId[u.id] || [];
      const roleName = u.r_role_name || u.role;
      const hasManager = roleRequiresManager(roleName) && Boolean(u.manager_id);
      return {
        id: u.id,
        tenant_id: u.tenant_id,
        team_id: u.team_id,
        manager_id: hasManager ? Number(u.manager_id) : null,
        role_id: u.r_role_id || u.role_id,
        name: u.name,
        email: u.email,
        role: roleName,
        status: u.status,
        can_send_campaigns: roleName === 'System Admin' ? true : u.can_send_campaigns !== 0,
        phone: u.phone,
        avatar: u.avatar,
        permissions: userPerms,
        created_at: toIsoString(u.created_at),
        team: u.tm_id
          ? { id: u.tm_id, name: u.tm_name, leader_id: u.tm_leader_id }
          : null,
        manager:
          hasManager && u.mgr_id
            ? {
                id: u.mgr_id,
                name: u.mgr_name,
                email: u.mgr_email,
                role: u.mgr_role,
              }
            : null,
        led_teams: ledByUserId[u.id] || [],
      };
    });

    const formattedTeams = teams.map((t) => ({
      id: t.id,
      tenant_id: t.tenant_id,
      name: t.name,
      description: t.description,
      leader_id: t.leader_id,
      leader: t.leader_id
        ? {
          id: t.leader_id,
          name: t.leader_name,
          email: t.leader_email,
          avatar: t.leader_avatar,
        }
        : null,
      members: membersByTeam[t.id] || [],
      members_count: (membersByTeam[t.id] || []).length,
      created_at: toIsoString(t.created_at),
    }));

    // System permissions from permissions table
    const dbPerms = await query<any>(
      "SELECT name, display_name, category, description FROM permissions WHERE name != 'manage_deals' ORDER BY category ASC, id ASC"
    );

    const canSeeAssignableRoles =
      adminUser || !scopedUser || scope.isManager || hasPermission(user, 'manage_team') || hasPermission(user, 'manage_roles');
    const assignableRoles = canSeeAssignableRoles
      ? formattedRoles.filter((r) => {
          if (adminUser) return true;
          if (r.name === 'System Admin') return false;
          if (scopedUser && isManagerExemptRole(r.name)) return false;
          if (scopedUser && (r.permissions.includes('manage_roles') || r.permissions.includes('manage_settings'))) {
            return false;
          }
          return true;
        })
      : [];

    const canEditGlobalPermissions =
      adminUser || (!scopedUser && hasPermission(user, 'manage_roles'));

    return NextResponse.json({
      users: formattedUsers,
      teams: formattedTeams,
      roles: assignableRoles,
      available_permissions: canEditGlobalPermissions
        ? dbPerms.map((p) => ({
            key: p.name,
            name: p.name,
            display_name: p.display_name,
            category: p.category,
            description: p.description,
          }))
        : [],
    });
  } catch (error: any) {
    console.error('Team index error:', error);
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

    const adminUser = isSystemAdmin(user);
    const scopedUser = isDepartmentScopedUser(user);
    const scope = await getManagedScope(user);
    const canManageTeamMembers =
      adminUser ||
      (!scopedUser && (hasPermission(user, 'manage_team') || hasPermission(user, 'manage_roles'))) ||
      scope.isManager;

    if (!canManageTeamMembers) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to add team members.' },
        { status: 403 }
      );
    }

    const canEditRoles = adminUser || (!scopedUser && hasPermission(user, 'manage_roles'));
    const deptTeamId = scopedUser ? await resolveUserDepartmentId(user) : null;
    const ledTeams = scopedUser
      ? await query<{ id: number }>('SELECT id FROM teams WHERE tenant_id = ? AND leader_id = ?', [
          user.tenant_id,
          user.id,
        ])
      : [];
    const allowedTeamIds = new Set<number>(
      [deptTeamId, ...ledTeams.map((t) => Number(t.id))].filter((id): id is number => Boolean(id))
    );

    const body = await request.json();
    const {
      name,
      email,
      password,
      phone,
      team_id,
      manager_id,
      role_id,
      role,
      permissions,
      new_role,
      can_send_campaigns,
    } = body;

    if (can_send_campaigns !== undefined && user.role !== 'System Admin') {
      return NextResponse.json(
        { message: 'Forbidden: Only Admin can configure campaign access for users.' },
        { status: 403 }
      );
    }

    if (!name || !email || !password) {
      return NextResponse.json(
        { errors: { name: ['Name, email, and password are required.'] } },
        { status: 422 }
      );
    }

    // Check unique email
    const existing = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return NextResponse.json(
        { errors: { email: ['The email has already been taken.'] } },
        { status: 422 }
      );
    }

    const hashedPassword = await hashPassword(password);
    const nowStr = toUtcSqlDatetime();

    // Atomic transaction for role creation/update, user creation, and role assignment
    const result = await withTransaction(async (conn) => {
      let finalRoleId: number;
      let finalRoleName: string;

      if (new_role && new_role.name) {
        if (!canEditRoles) {
          throw new Error('Forbidden: Only Admin users can create new custom roles.');
        }
        // Create new role on the fly
        const newRoleName = new_role.name.trim();

        // Check if role name already exists in tenant
        const [existingRole]: any = await conn.execute(
          'SELECT id FROM roles WHERE (tenant_id = ? OR tenant_id IS NULL) AND name = ?',
          [user.tenant_id, newRoleName]
        );

        if (existingRole.length > 0) {
          throw new Error(`A role with name "${newRoleName}" already exists.`);
        }

        const [rRes]: any = await conn.execute(
          `INSERT INTO roles (tenant_id, name, display_name, description, is_system, created_at, updated_at)
           VALUES (?, ?, ?, ?, 0, ?, ?)`,
          [user.tenant_id, newRoleName, new_role.display_name || newRoleName, new_role.description || null, nowStr, nowStr]
        );
        finalRoleId = rRes.insertId;
        finalRoleName = newRoleName;

        const rolePerms: string[] = Array.isArray(new_role.permissions) ? new_role.permissions : [];
        if (rolePerms.length > 0) {
          const [permRows]: any = await conn.query(
            `SELECT id, name FROM permissions WHERE name IN (${rolePerms.map(() => '?').join(',')})`,
            rolePerms
          );
          for (const p of permRows) {
            await conn.execute(
              'INSERT INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
              [finalRoleId, p.id]
            );
          }
        }
      } else {
        // Find existing role by role_id or role name
        let targetRole: any = null;
        if (role_id) {
          const [rRows]: any = await conn.execute(
            'SELECT * FROM roles WHERE id = ? AND (tenant_id = ? OR tenant_id IS NULL)',
            [role_id, user.tenant_id]
          );
          if (rRows.length > 0) targetRole = rRows[0];
        }

        if (!targetRole && role) {
          const [rRows]: any = await conn.execute(
            'SELECT * FROM roles WHERE name = ? AND (tenant_id = ? OR tenant_id IS NULL)',
            [role, user.tenant_id]
          );
          if (rRows.length > 0) targetRole = rRows[0];
        }

        if (!targetRole) {
          // Default to Sales Exec
          const [rRows]: any = await conn.execute(
            "SELECT * FROM roles WHERE name = 'Sales Exec' AND (tenant_id = ? OR tenant_id IS NULL) LIMIT 1",
            [user.tenant_id]
          );
          targetRole = rRows.length > 0 ? rRows[0] : null;
        }

        if (!targetRole) {
          throw new Error('No valid role found to assign to user.');
        }

        finalRoleId = targetRole.id;
        finalRoleName = targetRole.name;

        if (!adminUser && finalRoleName === 'System Admin') {
          throw new Error('Forbidden: Only System Admin can assign the System Admin role.');
        }
        if (scopedUser && isManagerExemptRole(finalRoleName)) {
          throw new Error('Forbidden: Managers cannot assign top-level System Admin or Operations Head roles.');
        }
        if (scopedUser) {
          const [rolePermRows]: any = await conn.query(
            `SELECT p.name
             FROM role_has_permissions rhp
             JOIN permissions p ON rhp.permission_id = p.id
             WHERE rhp.role_id = ?`,
            [finalRoleId]
          );
          const rolePermNames = rolePermRows.map((p: any) => p.name);
          if (rolePermNames.includes('manage_roles') || rolePermNames.includes('manage_settings')) {
            throw new Error('Forbidden: Scoped managers cannot assign administrative roles.');
          }
        }

        // If the admin modified permissions for this existing role in the user creation form
        if (Array.isArray(permissions) && canEditRoles) {
          // Safeguard: System Admin must retain manage_roles
          if (finalRoleName === 'System Admin' && !permissions.includes('manage_roles')) {
            throw new Error('The "System Admin" role must retain the "manage_roles" permission.');
          }

          // Update role's permissions in role_has_permissions
          await conn.execute('DELETE FROM role_has_permissions WHERE role_id = ?', [finalRoleId]);

          if (permissions.length > 0) {
            const [permRows]: any = await conn.query(
              `SELECT id, name FROM permissions WHERE name IN (${permissions.map(() => '?').join(',')})`,
              permissions
            );
            for (const p of permRows) {
              await conn.execute(
                'INSERT INTO role_has_permissions (role_id, permission_id) VALUES (?, ?)',
                [finalRoleId, p.id]
              );
            }
          }
        }
      }

      const effectiveRawManagerId =
        !adminUser && scope.isManager && (manager_id === undefined || manager_id === null || manager_id === '')
          ? user.id
          : manager_id;

      const managerCheck = await resolveValidatedManagerId({
        tenantId: user.tenant_id,
        roleName: finalRoleName,
        rawManagerId: effectiveRawManagerId,
        requireWhenAvailable: true,
        dbQuery: async (sql, params = []) => {
          const [rows]: any = await conn.query(sql, params);
          return rows;
        },
      });
      if (managerCheck.error) {
        throw new Error(managerCheck.error);
      }

      if (
        !adminUser &&
        scopedUser &&
        managerCheck.managerId !== null &&
        scope.visibleUserIds &&
        !scope.visibleUserIds.includes(managerCheck.managerId)
      ) {
        throw new Error('Forbidden: Reporting manager must be yourself or a manager within your team.');
      }

      let resolvedTeamId = team_id ? Number(team_id) : null;
      if (scopedUser) {
        if (resolvedTeamId && !allowedTeamIds.has(resolvedTeamId)) {
          resolvedTeamId = deptTeamId;
        } else if (!resolvedTeamId) {
          resolvedTeamId = deptTeamId;
        }
      }

      const finalCanSendCampaigns =
        finalRoleName === 'System Admin'
          ? 1
          : can_send_campaigns === false
            ? 0
            : 1;

      // Create the user
      const [uRes]: any = await conn.execute(
        `INSERT INTO users (tenant_id, team_id, manager_id, role_id, name, email, password, role, status, can_send_campaigns, phone, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
        [
          user.tenant_id,
          resolvedTeamId,
          managerCheck.managerId,
          finalRoleId,
          name,
          email,
          hashedPassword,
          finalRoleName,
          finalCanSendCampaigns,
          phone || null,
          nowStr,
          nowStr,
        ]
      );
      const newUserId = uRes.insertId;

      // Assign role in user_roles pivot table
      await conn.execute('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [
        newUserId,
        finalRoleId,
      ]);

      return {
        userId: newUserId,
        roleId: finalRoleId,
        roleName: finalRoleName,
      };
    });

    // Fetch created user with dynamic permissions
    const newUser = await queryOne<any>(
      `SELECT u.id, u.tenant_id, u.team_id, u.manager_id, u.role_id, u.name, u.email, u.role, u.status, COALESCE(u.can_send_campaigns, 1) as can_send_campaigns, u.phone, u.avatar,
              tm.id as tm_id, tm.name as tm_name,
              mgr.id as mgr_id, mgr.name as mgr_name, mgr.email as mgr_email, mgr.role as mgr_role
       FROM users u
       LEFT JOIN teams tm ON u.team_id = tm.id
       LEFT JOIN users mgr ON u.manager_id = mgr.id AND mgr.tenant_id = u.tenant_id
       WHERE u.id = ?`,
      [result.userId]
    );

    const userPerms = await query<any>(
      `SELECT p.name
       FROM role_has_permissions rhp
       JOIN permissions p ON rhp.permission_id = p.id
       WHERE rhp.role_id = ?`,
      [result.roleId]
    );

    const createdHasManager = roleRequiresManager(newUser.role) && Boolean(newUser.manager_id);

    return NextResponse.json(
      {
        message: 'Team member added successfully',
        data: {
          ...newUser,
          manager_id: createdHasManager ? Number(newUser.manager_id) : null,
          can_send_campaigns: newUser.role === 'System Admin' ? true : newUser.can_send_campaigns !== 0,
          permissions: userPerms.map((p) => p.name),
          team: newUser.tm_id ? { id: newUser.tm_id, name: newUser.tm_name } : null,
          manager:
            createdHasManager && newUser.mgr_id
              ? {
                  id: newUser.mgr_id,
                  name: newUser.mgr_name,
                  email: newUser.mgr_email,
                  role: newUser.mgr_role,
                }
              : null,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create team member error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 422 });
  }
}
