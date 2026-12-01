import { NextResponse } from 'next/server';
import { requireAuth, hasPermission, isDepartmentScopedUser } from '@/lib/server/auth';
import { query, queryOne, execute } from '@/lib/server/db';

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (isDepartmentScopedUser(user) || !hasPermission(user, 'manage_team')) {
      return NextResponse.json(
        { message: 'Unauthorized: You do not have permission to edit team members.' },
        { status: 403 }
      );
    }
    const teamId = Number(params.id);
    const body = await request.json();
    const { user_id } = body;

    const team = await queryOne<any>(
      'SELECT * FROM teams WHERE id = ? AND tenant_id = ?',
      [teamId, user.tenant_id]
    );

    if (!team) {
      return NextResponse.json({ message: 'Team not found.' }, { status: 404 });
    }

    const targetUser = await queryOne<any>(
      'SELECT id, name FROM users WHERE id = ? AND tenant_id = ?',
      [user_id, user.tenant_id]
    );

    if (!targetUser) {
      return NextResponse.json({ message: 'User not found.' }, { status: 404 });
    }

    await execute('UPDATE users SET team_id = ? WHERE id = ?', [team.id, targetUser.id]);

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
      message: `User ${targetUser.name} assigned to ${team.name}`,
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
    console.error('Assign team member error:', error);
    return NextResponse.json({ message: error.message || 'Server error' }, { status: 500 });
  }
}
