import { NextResponse } from 'next/server';
import {
  requireAuth,
  hasPermission,
  ensureSystemAdminAvailable,
  isDepartmentScopedUser,
  userCanManageCampaignAccess,
} from '@/lib/server/auth';
import { query, queryOne, execute, withTransaction, toIsoString } from '@/lib/server/db';

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;

    if (
      isDepartmentScopedUser(user) ||
      (!hasPermission(user, 'manage_team') && !hasPermission(user, 'manage_roles'))
    ) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to edit team members.' },
        { status: 403 }
      );
    }

    const targetUserId = Number(params.id);
    const body = await request.json();

    if (body?.can_send_campaigns !== undefined && !userCanManageCampaignAccess(user)) {
      return NextResponse.json(
        { message: 'Forbidden: Only Admin can enable or disable campaign access for users.' },
        { status: 403 }
      );
    }

    const targetUser = await queryOne<any>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [targetUserId, user.tenant_id]
    );

    if (!targetUser) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 });
    }

    const { name, role_id, role, status, phone, team_id, can_send_campaigns } = body;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    // Safeguard: Check if removing/deactivating the last active System Admin
    // Note: super_admin commented out - platform is in-house for our organization
    const isTargetSystemAdmin = targetUser.role === 'System Admin' /* || targetUser.role === 'super_admin' */;
    const isChangingRole = (role && role !== targetUser.role) || (role_id && role_id !== targetUser.role_id);
    const isDeactivating = status && status !== 'active' && targetUser.status === 'active';

    if (isTargetSystemAdmin && (isChangingRole || isDeactivating)) {
      const otherAdminsExist = await ensureSystemAdminAvailable(user.tenant_id, targetUser.id);
      if (!otherAdminsExist) {
        return NextResponse.json(
          {
            message:
              'Action blocked: You cannot reassign or deactivate the last active System Admin in this workspace.',
          },
          { status: 422 }
        );
      }
    }

    let finalRoleId: number | null = targetUser.role_id;
    let finalRoleName: string = targetUser.role;

    if (role_id) {
      const r = await queryOne<any>(
        'SELECT id, name FROM roles WHERE id = ? AND (tenant_id = ? OR tenant_id IS NULL)',
        [role_id, user.tenant_id]
      );
      if (r) {
        finalRoleId = r.id;
        finalRoleName = r.name;
      }
    } else if (role) {
      const r = await queryOne<any>(
        'SELECT id, name FROM roles WHERE name = ? AND (tenant_id = ? OR tenant_id IS NULL)',
        [role, user.tenant_id]
      );
      if (r) {
        finalRoleId = r.id;
        finalRoleName = r.name;
      } else {
        finalRoleName = role;
      }
    }

    const nextCanSendCampaigns =
      finalRoleName === 'System Admin'
        ? 1
        : can_send_campaigns !== undefined
        ? can_send_campaigns
          ? 1
          : 0
        : targetUser.can_send_campaigns !== 0
        ? 1
        : 0;

    await withTransaction(async (conn) => {
      await conn.execute(
        `UPDATE users
         SET name = COALESCE(?, name),
             role = ?,
             role_id = ?,
             status = COALESCE(?, status),
             can_send_campaigns = ?,
             phone = ?,
             team_id = ?,
             updated_at = ?
         WHERE id = ?`,
        [
          name ?? null,
          finalRoleName,
          finalRoleId,
          status ?? null,
          nextCanSendCampaigns,
          phone !== undefined ? phone : targetUser.phone,
          team_id !== undefined ? team_id : targetUser.team_id,
          nowStr,
          targetUser.id,
        ]
      );

      if (finalRoleId) {
        await conn.execute('DELETE FROM user_roles WHERE user_id = ?', [targetUser.id]);
        await conn.execute('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [
          targetUser.id,
          finalRoleId,
        ]);
      }
    });

    const updated = await queryOne<any>(
      `SELECT u.id, u.tenant_id, u.team_id, u.role_id, u.name, u.email, u.role, u.status, COALESCE(u.can_send_campaigns, 1) as can_send_campaigns, u.phone, u.avatar,
              tm.id as tm_id, tm.name as tm_name
       FROM users u
       LEFT JOIN teams tm ON u.team_id = tm.id
       WHERE u.id = ?`,
      [targetUser.id]
    );

    const userPerms = finalRoleId
      ? await query<any>(
          `SELECT p.name
           FROM role_has_permissions rhp
           JOIN permissions p ON rhp.permission_id = p.id
           WHERE rhp.role_id = ?`,
          [finalRoleId]
        )
      : [];

    return NextResponse.json({
      message: 'Team member updated',
      data: {
        ...updated,
        can_send_campaigns: updated.role === 'System Admin' ? true : updated.can_send_campaigns !== 0,
        permissions: userPerms.map((p) => p.name),
        team: updated.tm_id ? { id: updated.tm_id, name: updated.tm_name } : null,
      },
    });
  } catch (error: any) {
    console.error('Update team member error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;

    if (
      isDepartmentScopedUser(user) ||
      (!hasPermission(user, 'manage_team') && !hasPermission(user, 'manage_roles'))
    ) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to remove team members.' },
        { status: 403 }
      );
    }

    const targetUserId = Number(params.id);

    if (targetUserId === user.id) {
      return NextResponse.json(
        { message: 'Action blocked: You cannot delete your own account.' },
        { status: 422 }
      );
    }

    const targetUser = await queryOne<any>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [targetUserId, user.tenant_id]
    );

    if (!targetUser) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 });
    }

    // Safeguard: Cannot delete the last active System Admin
    // Note: super_admin commented out - platform is in-house for our organization
    const isTargetSystemAdmin = targetUser.role === 'System Admin' /* || targetUser.role === 'super_admin' */;
    if (isTargetSystemAdmin) {
      const otherAdminsExist = await ensureSystemAdminAvailable(user.tenant_id, targetUser.id);
      if (!otherAdminsExist) {
        return NextResponse.json(
          {
            message:
              'Action blocked: You cannot delete the last active System Admin in this workspace.',
          },
          { status: 422 }
        );
      }
    }

    await withTransaction(async (conn) => {
      await conn.execute('DELETE FROM user_roles WHERE user_id = ?', [targetUserId]);
      await conn.execute('DELETE FROM conversation_user WHERE user_id = ?', [targetUserId]);
      await conn.execute('UPDATE conversations SET assigned_user_id = NULL WHERE assigned_user_id = ?', [targetUserId]);
      await conn.execute('UPDATE teams SET leader_id = NULL WHERE leader_id = ?', [targetUserId]);
      await conn.execute('DELETE FROM users WHERE id = ?', [targetUserId]);
    });

    return NextResponse.json({ message: `Team member "${targetUser.name}" has been removed.` });
  } catch (error: any) {
    console.error('Delete team member error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
