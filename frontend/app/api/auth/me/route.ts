import { NextResponse } from 'next/server';
import {
  requireAuth,
  isLineManager,
  isSystemAdmin,
  getSubordinates,
  getUserDepartmentScope,
} from '@/lib/server/auth';
import { toIsoString, query } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user, tenant } = authOrResponse;

    const adminUser = isSystemAdmin(user);
    const lineManager = await isLineManager(user);
    const subordinates = lineManager ? await getSubordinates(user) : [];
    const ledTeams = await query<{ id: number; name: string }>(
      'SELECT id, name FROM teams WHERE tenant_id = ? AND leader_id = ? ORDER BY name ASC',
      [user.tenant_id, user.id]
    );
    const departmentScope = getUserDepartmentScope(user);

    return NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          can_send_campaigns: user.can_send_campaigns !== false,
          avatar: user.avatar,
          phone: user.phone,
          permissions: user.permissions || [],
          tenant_id: user.tenant_id,
          team_id: user.team_id,
          team: user.team,
          manager_id: user.manager_id,
          manager: user.manager,
          led_teams: ledTeams,
          department_scope: departmentScope,
          is_admin: adminUser,
          is_line_manager: lineManager,
          subordinates: subordinates,
        },
        tenant: tenant
          ? {
              id: tenant.id,
              name: tenant.name,
              slug: tenant.slug,
              industry: tenant.industry,
              status: tenant.status,
              settings: tenant.settings || {},
              trial_ends_at: toIsoString(tenant.trial_ends_at),
              plan: tenant.plan || 'Starter Plan',
              billing_cycle: tenant.billing_cycle || 'monthly',
            }
          : null,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (error: unknown) {
    console.error('Auth me error:', error);
    const message = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
