import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { ensureDefaultDepartments, resolveUserDepartmentId } from '@/lib/server/departments';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    await ensureDefaultDepartments(user.tenant_id);
    const scopedUser = isDepartmentScopedUser(user);
    const deptTeamId = scopedUser ? await resolveUserDepartmentId(user) : null;

    const teams = await query<any>(
      `SELECT t.*, u.id as leader_id, u.name as leader_name, u.email as leader_email, u.avatar as leader_avatar, u.role as leader_role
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

    const result = teams.map((t) => ({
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
            role: t.leader_role,
          }
        : null,
      members: membersByTeam[t.id] || [],
      members_count: (membersByTeam[t.id] || []).length,
      created_at: toIsoString(t.created_at),
    }));

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Teams list error:', error);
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
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_team')) {
      return NextResponse.json(
        { message: 'Unauthorized: Only Admin users with manage_team permission can create teams.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { name, description, leader_id, member_ids } = body;

    if (!name) {
      return NextResponse.json({ errors: { name: ['Team name is required.'] } }, { status: 422 });
    }

    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const res = await execute(
      `INSERT INTO teams (tenant_id, name, description, leader_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.tenant_id, name, description ?? null, leader_id ?? null, nowStr, nowStr]
    );

    const teamId = res.insertId;

    if (Array.isArray(member_ids) && member_ids.length > 0) {
      await execute(
        `UPDATE users SET team_id = ? WHERE tenant_id = ? AND id IN (${member_ids.map(() => '?').join(',')})`,
        [teamId, user.tenant_id, ...member_ids]
      );
    }

    if (leader_id) {
      await execute('UPDATE users SET team_id = ? WHERE tenant_id = ? AND id = ?', [
        teamId,
        user.tenant_id,
        leader_id,
      ]);
    }

    const team = await queryOne<any>(
      `SELECT t.*, u.id as leader_id, u.name as leader_name, u.email as leader_email, u.avatar as leader_avatar
       FROM teams t
       LEFT JOIN users u ON t.leader_id = u.id
       WHERE t.id = ?`,
      [teamId]
    );

    const members = await query<any>(
      'SELECT id, team_id, name, email, role, avatar FROM users WHERE tenant_id = ? AND team_id = ?',
      [user.tenant_id, teamId]
    );

    return NextResponse.json(
      {
        message: 'Team created successfully',
        data: {
          id: team.id,
          name: team.name,
          description: team.description,
          leader: team.leader_id
            ? {
                id: team.leader_id,
                name: team.leader_name,
                email: team.leader_email,
                avatar: team.leader_avatar,
              }
            : null,
          members,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create team error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
