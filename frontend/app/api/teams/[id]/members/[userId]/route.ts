import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { query, queryOne, execute } from '@/lib/server/db';

export async function DELETE(
  request: Request,
  { params }: { params: { id: string; userId: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_team')) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to remove team members.' },
        { status: 403 }
      );
    }
    const teamId = Number(params.id);
    const targetUserId = Number(params.userId);

    const team = await queryOne<any>(
      'SELECT * FROM teams WHERE id = ? AND tenant_id = ?',
      [teamId, user.tenant_id]
    );

    if (!team) {
      return NextResponse.json({ message: 'Team not found.' }, { status: 404 });
    }

    const targetUser = await queryOne<any>(
      'SELECT id, name FROM users WHERE id = ? AND tenant_id = ?',
      [targetUserId, user.tenant_id]
    );

    if (!targetUser) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 });
    }

    await execute('UPDATE users SET team_id = NULL WHERE id = ? AND team_id = ?', [
      targetUser.id,
      team.id,
    ]);

    if (team.leader_id === targetUser.id) {
      await execute('UPDATE teams SET leader_id = NULL WHERE id = ?', [team.id]);
    }

    const updatedTeam = await queryOne<any>(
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
      message: `User ${targetUser.name} removed from ${team.name}`,
      data: {
        id: updatedTeam.id,
        name: updatedTeam.name,
        leader: updatedTeam.leader_id
          ? {
              id: updatedTeam.leader_id,
              name: updatedTeam.leader_name,
              email: updatedTeam.leader_email,
              avatar: updatedTeam.leader_avatar,
            }
          : null,
        members,
      },
    });
  } catch (error: any) {
    console.error('Remove team member error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
