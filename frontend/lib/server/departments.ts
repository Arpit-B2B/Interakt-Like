import { query, queryOne, execute } from '@/lib/server/db';
import { AuthenticatedUser, getUserDepartmentScope } from '@/lib/server/auth';

export const CORE_DEPARTMENTS = [
  {
    name: 'Sales',
    description: 'Sales department managing customer leads, inquiries, deals, and outbound sales conversations.',
  },
  {
    name: 'Purchase',
    description: 'Purchase department managing vendors, suppliers, procurement orders, and partner communications.',
  },
  {
    name: 'Admin',
    description: 'Administration department overseeing workspace settings, governance, teams, and cross-team operations.',
  },
] as const;

/**
 * Ensures the three standard departments (Sales, Purchase, Admin) exist for a tenant
 * and assigns any unmapped users to their matching default department.
 */
export async function ensureDefaultDepartments(tenantId: number): Promise<Record<string, number>> {
  const tenantUsers = await query<any>(
    'SELECT id, role, team_id, status FROM users WHERE tenant_id = ? ORDER BY id ASC',
    [tenantId]
  );

  const findActiveLeader = (predicate: (u: any) => boolean): number | null => {
    const match = tenantUsers.find((u) => u.status === 'active' && predicate(u));
    return match ? Number(match.id) : null;
  };

  const leaderByDept: Record<string, number | null> = {
    Sales: findActiveLeader((u) => {
      const r = String(u.role || '').toLowerCase();
      return r.includes('sales') && (r.includes('lm') || r.includes('manager'));
    }),
    Purchase: findActiveLeader((u) => {
      const r = String(u.role || '').toLowerCase();
      return r.includes('purchase') && (r.includes('lm') || r.includes('manager'));
    }),
    Admin: findActiveLeader((u) => u.role === 'System Admin' || u.role === 'tenant_admin'),
  };

  const deptIdByName: Record<string, number> = {};

  for (const def of CORE_DEPARTMENTS) {
    const existing = await queryOne<any>(
      'SELECT id, leader_id FROM teams WHERE tenant_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
      [tenantId, def.name]
    );

    if (existing) {
      deptIdByName[def.name] = Number(existing.id);
      if (!existing.leader_id && leaderByDept[def.name]) {
        await execute('UPDATE teams SET leader_id = ?, updated_at = NOW() WHERE id = ?', [
          leaderByDept[def.name],
          existing.id,
        ]);
      }
    } else {
      const res = await execute(
        `INSERT INTO teams (tenant_id, name, description, leader_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, NOW(), NOW())`,
        [tenantId, def.name, def.description, leaderByDept[def.name]]
      );
      deptIdByName[def.name] = res.insertId;
    }
  }

  for (const u of tenantUsers) {
    if (u.team_id) continue;
    const r = String(u.role || '').toLowerCase();
    const targetDept = r.includes('sales')
      ? 'Sales'
      : r.includes('purchase')
      ? 'Purchase'
      : 'Admin';
    await execute('UPDATE users SET team_id = ?, updated_at = NOW() WHERE id = ?', [
      deptIdByName[targetDept],
      u.id,
    ]);
  }

  return deptIdByName;
}

/**
 * Resolves the user's department team ID (uses user.team_id when set, or falls back to their role department).
 */
export async function resolveUserDepartmentId(user: AuthenticatedUser): Promise<number | null> {
  if (user.team_id) {
    return user.team_id;
  }
  const scope = getUserDepartmentScope(user);
  const targetName = scope === 'sales' ? 'Sales' : scope === 'purchase' ? 'Purchase' : 'Admin';
  const row = await queryOne<{ id: number }>(
    'SELECT id FROM teams WHERE tenant_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
    [user.tenant_id, targetName]
  );
  return row ? Number(row.id) : null;
}
