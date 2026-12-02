import { NextResponse } from 'next/server';
import { queryOne, execute, parseJson } from '@/lib/server/db';
import {
  verifyPassword,
  createSanctumToken,
  ensureUsersCampaignAccessColumn,
  resolveUserRoleAndPermissions,
  getUserDepartmentScope,
} from '@/lib/server/auth';

export async function POST(request: Request) {
  try {
    await ensureUsersCampaignAccessColumn();
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { errors: { email: ['The email and password fields are required.'] } },
        { status: 422 }
      );
    }

    const user = await queryOne<any>(
      `SELECT u.*, t.id as t_id, t.name as t_name, t.slug as t_slug, t.status as t_status, t.settings as t_settings,
              tm.id as team_id_val, tm.name as team_name_val, tm.leader_id as team_leader_id_val
       FROM users u
       LEFT JOIN tenants t ON u.tenant_id = t.id
       LEFT JOIN teams tm ON u.team_id = tm.id
       WHERE u.email = ?`,
      [email]
    );

    if (!user || !(await verifyPassword(password, user.password))) {
      return NextResponse.json(
        {
          message: 'The provided credentials do not match our records.',
          errors: { email: ['The provided credentials do not match our records.'] },
        },
        { status: 422 }
      );
    }

    if (user.status !== 'active') {
      return NextResponse.json({ message: 'Your account is deactivated.' }, { status: 403 });
    }

    // In-house deployment: ensure user is bound to default in-house tenant
    let tenantId = user.tenant_id;
    let tenantName = user.t_name;
    let tenantSlug = user.t_slug;
    let tenantSettings = parseJson(user.t_settings, {});

    if (!tenantId) {
      const defaultTenant = await queryOne<any>('SELECT * FROM tenants LIMIT 1');
      if (defaultTenant) {
        tenantId = defaultTenant.id;
        tenantName = defaultTenant.name;
        tenantSlug = defaultTenant.slug;
        tenantSettings = parseJson(defaultTenant.settings, {});
        await execute('UPDATE users SET tenant_id = ? WHERE id = ?', [tenantId, user.id]);
      }
    }

    if (user.t_status === 'suspended') {
      return NextResponse.json(
        { message: 'Your company workspace has been suspended. Please contact support.' },
        { status: 403 }
      );
    }

    const token = await createSanctumToken(user.id);
    const { roleName, permissions } = await resolveUserRoleAndPermissions(user, tenantId);
    const team = user.team_id_val
      ? {
          id: user.team_id_val,
          name: user.team_name_val,
          leader_id: user.team_leader_id_val,
        }
      : null;
    const departmentScope = getUserDepartmentScope({ role: roleName, team });

    return NextResponse.json({
      message: 'Logged in successfully',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: roleName,
        status: user.status,
        can_send_campaigns:
          roleName === 'System Admin'
            ? true
            : Number(user.can_send_campaigns ?? 1) !== 0 && user.can_send_campaigns !== false,
        avatar: user.avatar,
        phone: user.phone,
        permissions,
        tenant_id: tenantId,
        tenant_name: tenantName,
        team_id: user.team_id,
        team,
        department_scope: departmentScope,
      },
      tenant: tenantId
        ? {
            id: tenantId,
            name: tenantName,
            slug: tenantSlug,
            settings: tenantSettings,
          }
        : null,
    });
  } catch (error: any) {
    console.error('Login error:', error);
    return NextResponse.json({ message: error.message || 'Internal server error' }, { status: 500 });
  }
}
