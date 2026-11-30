import { NextResponse } from 'next/server';
import { requireAuth, hasPermission } from '@/lib/server/auth';
import { query, queryOne, execute } from '@/lib/server/db';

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
    if (!hasPermission(user, 'manage_team')) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to manage teams.' },
        { status: 403 }
      );
    }
    if (!hasPermission(user, 'manage_team')) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to manage teams.' },
        { status: 403 }
      );
    }
    const teamId = Number(params.id);
    const body = await request.json();

    const team = await queryOne<any>(
      'SELECT * FROM teams WHERE id = ? AND tenant_id = ?',
      [teamId, user.tenant_id]
    );

    if (!team) {
      return NextResponse.json({ message: 'Team not found.' }, { status: 404 });
    }

    const { name, description, leader_id, member_ids } = body;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    await execute(
      `UPDATE teams
       SET name = COALESCE(?, name),
           description = ?,
           leader_id = ?,
           updated_at = ?
       WHERE id = ?`,
      [
        name ?? null,
        description !== undefined ? description : team.description,
        leader_id !== undefined ? leader_id : team.leader_id,
        nowStr,
        team.id,
      ]
    );

    if (Array.isArray(member_ids)) {
      // Unassign members no longer in member_ids
      if (member_ids.length > 0) {
        await execute(
          `UPDATE users SET team_id = NULL WHERE tenant_id = ? AND team_id = ? AND id NOT IN (${member_ids.map(() => '?').join(',')})`,
          [user.tenant_id, team.id, ...member_ids]
        );
        await execute(
          `UPDATE users SET team_id = ? WHERE tenant_id = ? AND id IN (${member_ids.map(() => '?').join(',')})`,
          [team.id, user.tenant_id, ...member_ids]
        );
      } else {
        await execute('UPDATE users SET team_id = NULL WHERE tenant_id = ? AND team_id = ?', [
          user.tenant_id,
          team.id,
        ]);
      }
    }

    const updated = await queryOne<any>(
      `SELECT t.*, u.id as leader_id, u.name as leader_name, u.email as leader_email, u.avatar as leader_avatar
       FROM teams t
       LEFT JOIN users u ON t.leader_id = u.id
       WHERE t.id = ?`,
      [team.id]
    );

    const members = await query<any>(
      'SELECT id, team_id, name, email, role, avatar FROM users WHERE tenant_id = ? AND team_id = ?',
      [user.tenant_id, team.id]
    );

    return NextResponse.json({
      message: 'Team updated successfully',
      data: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        leader: updated.leader_id
          ? {
              id: updated.leader_id,
              name: updated.leader_name,
              email: updated.leader_email,
              avatar: updated.leader_avatar,
            }
          : null,
        members,
      },
    });
  } catch (error: any) {
    console.error('Update team error:', error);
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
    if (!hasPermission(user, 'manage_team')) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to manage teams.' },
        { status: 403 }
      );
    }
    const teamId = Number(params.id);

    const team = await queryOne<any>(
      'SELECT id FROM teams WHERE id = ? AND tenant_id = ?',
      [teamId, user.tenant_id]
    );

    if (!team) {
      return NextResponse.json({ message: 'Team not found.' }, { status: 404 });
    }

    await execute('UPDATE users SET team_id = NULL WHERE tenant_id = ? AND team_id = ?', [
      user.tenant_id,
      team.id,
    ]);
    await execute('DELETE FROM teams WHERE id = ?', [team.id]);

    return NextResponse.json({ message: 'Team deleted successfully' });
  } catch (error: any) {
    console.error('Delete team error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
