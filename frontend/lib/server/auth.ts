import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute, parseJson } from './db';
import { APP_TIMEZONE } from '@/lib/timezone';
import { roleRequiresManager, isManagerExemptRole } from '@/lib/department';

export interface AuthenticatedUser {
  id: number;
  tenant_id: number;
  team_id: number | null;
  manager_id: number | null;
  role_id: number | null;
  name: string;
  email: string;
  role: string;
  status: 'active' | 'inactive';
  can_send_campaigns: boolean;
  phone: string | null;
  avatar: string | null;
  permissions: string[];
  created_at?: string;
  team?: {
    id: number;
    name: string;
    leader_id?: number | null;
  } | null;
  manager?: {
    id: number;
    name: string;
    email?: string;
    role?: string;
  } | null;
}

export interface TenantInfo {
  id: number;
  name: string;
  slug: string;
  industry?: string;
  status: 'active' | 'suspended' | 'trial';
  settings: Record<string, any>;
  trial_ends_at?: string | null;
  plan?: string;
  billing_cycle?: 'monthly' | 'yearly';
}

export interface AuthContext {
  user: AuthenticatedUser;
  tenant: TenantInfo;
  token?: string;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function createSanctumToken(userId: number, name = 'auth_token'): Promise<string> {
  const plainToken = crypto.randomBytes(20).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(plainToken).digest('hex');

  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  const res = await execute(
    `INSERT INTO personal_access_tokens (tokenable_type, tokenable_id, name, token, abilities, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ['App\\Models\\User', userId, name, tokenHash, '["*"]', now, now]
  );

  return `${res.insertId}|${plainToken}`;
}

export async function revokeToken(tokenIdOrRaw: string): Promise<void> {
  if (tokenIdOrRaw.includes('|')) {
    const id = Number(tokenIdOrRaw.split('|')[0]);
    if (!isNaN(id)) {
      await execute('DELETE FROM personal_access_tokens WHERE id = ?', [id]);
      return;
    }
  }
  const hash = crypto.createHash('sha256').update(tokenIdOrRaw).digest('hex');
  await execute('DELETE FROM personal_access_tokens WHERE token = ? OR token = ?', [hash, tokenIdOrRaw]);
}

export async function ensureUsersCampaignAccessColumn(): Promise<void> {
  const g = globalThis as any;
  if (g.__ineraktUsersCampaignColReady) return;

  try {
    const cols = await query<any>("SHOW COLUMNS FROM users LIKE 'can_send_campaigns'");
    if (cols.length === 0) {
      await execute(
        'ALTER TABLE users ADD COLUMN can_send_campaigns TINYINT(1) NOT NULL DEFAULT 1 AFTER status'
      );
    }
    g.__ineraktUsersCampaignColReady = true;
  } catch (err) {
    console.warn('Could not ensure users.can_send_campaigns column:', err);
  }
}

export async function resolveUserRoleAndPermissions(
  userRow: Pick<any, 'id' | 'role' | 'role_id'>,
  tenantId: number | null
): Promise<{ roleId: number | null; roleName: string; permissions: string[] }> {
  let roleRow = await queryOne<any>(
    `SELECT r.id, r.name, r.display_name
     FROM roles r
     JOIN user_roles ur ON r.id = ur.role_id
     WHERE ur.user_id = ?
     LIMIT 1`,
    [userRow.id]
  );

  if (!roleRow && userRow.role_id) {
    roleRow = await queryOne<any>(
      'SELECT id, name, display_name FROM roles WHERE id = ?',
      [userRow.role_id]
    );
  }

  if (!roleRow && userRow.role) {
    roleRow = await queryOne<any>(
      'SELECT id, name, display_name FROM roles WHERE name = ? AND (tenant_id = ? OR tenant_id IS NULL) LIMIT 1',
      [userRow.role, tenantId]
    );
  }

  let permissions: string[] = [];
  let roleName = userRow.role;
  let roleId: number | null = null;

  if (roleRow) {
    roleId = roleRow.id;
    roleName = roleRow.name;

    const permRows = await query<any>(
      `SELECT p.name
       FROM permissions p
       JOIN role_has_permissions rhp ON p.id = rhp.permission_id
       WHERE rhp.role_id = ?`,
      [roleRow.id]
    );
    permissions = permRows.map((p) => p.name);
  } else {
    if (/* userRow.role === 'super_admin' || userRow.role === 'tenant_admin' || */ userRow.role === 'System Admin') {
      permissions = [
        'view_all_chats',
        'manage_contacts',
        'delete_contacts',
        'manage_team',
        'manage_settings',
        'send_templates',
        'view_reports',
        'manage_roles',
        'assign_chats',
        'manage_campaigns',
        'manage_groups',
      ];
    } else if (userRow.role === 'manager' || userRow.role === 'Sales LM' || userRow.role === 'Purchase LM' || userRow.role === 'Operations Head') {
      permissions = ['view_all_chats', 'manage_contacts', 'send_templates', 'view_reports'];
    } else {
      permissions = ['manage_contacts', 'send_templates'];
    }
  }

  return { roleId, roleName, permissions };
}

export async function getAuthContext(request: Request | NextRequest): Promise<AuthContext | null> {
  await ensureUsersCampaignAccessColumn();
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) {
    return null;
  }

  let tokenRow: any = null;

  if (rawToken.includes('|')) {
    const [idStr, plain] = rawToken.split('|');
    const id = Number(idStr);
    if (!isNaN(id)) {
      const hash = crypto.createHash('sha256').update(plain).digest('hex');
      tokenRow = await queryOne(
        'SELECT * FROM personal_access_tokens WHERE id = ? AND token = ?',
        [id, hash]
      );
    }
  }

  if (!tokenRow) {
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    tokenRow = await queryOne(
      'SELECT * FROM personal_access_tokens WHERE token = ? OR token = ?',
      [hash, rawToken]
    );
  }

  if (!tokenRow) {
    return null;
  }

  // Update token last_used_at asynchronously
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  execute('UPDATE personal_access_tokens SET last_used_at = ? WHERE id = ?', [now, tokenRow.id]).catch(() => {});

  const userId = tokenRow.tokenable_id;
  const userRow = await queryOne<any>(
    `SELECT u.*, 
            tm.id as team_id_val, tm.name as team_name_val, tm.leader_id as team_leader_id_val,
            mgr.id as mgr_id_val, mgr.name as mgr_name_val, mgr.email as mgr_email_val, mgr.role as mgr_role_val
     FROM users u
     LEFT JOIN teams tm ON u.team_id = tm.id
     LEFT JOIN users mgr ON u.manager_id = mgr.id AND mgr.tenant_id = u.tenant_id
     WHERE u.id = ?`,
    [userId]
  );

  if (!userRow || userRow.status !== 'active') {
    return null;
  }

  // Bind to in-house default tenant if user has none
  let tenantId = userRow.tenant_id;
  if (!tenantId) {
    const defaultTenant = await queryOne<any>('SELECT id FROM tenants LIMIT 1');
    if (defaultTenant) {
      tenantId = defaultTenant.id;
      await execute('UPDATE users SET tenant_id = ? WHERE id = ?', [tenantId, userRow.id]);
    }
  }

  const tenantRow = await queryOne<any>(
    `SELECT t.*, p.name as plan_name, s.billing_cycle as sub_billing_cycle
     FROM tenants t
     LEFT JOIN subscriptions s ON (s.tenant_id = t.id AND s.status IN ('active', 'trialing'))
     LEFT JOIN plans p ON s.plan_id = p.id
     WHERE t.id = ?`,
    [tenantId]
  );

  if (!tenantRow || tenantRow.status === 'suspended') {
    return null;
  }

  const { roleId, roleName, permissions } = await resolveUserRoleAndPermissions(userRow, tenantId);

  const hasManager = roleRequiresManager(roleName) && Boolean(userRow.manager_id);
  const user: AuthenticatedUser = {
    id: userRow.id,
    tenant_id: tenantId,
    team_id: userRow.team_id,
    manager_id: hasManager ? Number(userRow.manager_id) : null,
    role_id: roleId,
    name: userRow.name,
    email: userRow.email,
    role: roleName,
    status: userRow.status,
    can_send_campaigns:
      roleName === 'System Admin'
        ? true
        : Number(userRow.can_send_campaigns ?? 1) !== 0 && userRow.can_send_campaigns !== false,
    phone: userRow.phone,
    avatar: userRow.avatar,
    permissions,
    created_at: userRow.created_at,
    team: userRow.team_id_val
      ? {
          id: userRow.team_id_val,
          name: userRow.team_name_val,
          leader_id: userRow.team_leader_id_val,
        }
      : null,
    manager:
      hasManager && userRow.mgr_id_val
        ? {
            id: userRow.mgr_id_val,
            name: userRow.mgr_name_val,
            email: userRow.mgr_email_val,
            role: userRow.mgr_role_val,
          }
        : null,
  };

  const tenantSettings = {
    ...parseJson<Record<string, any>>(tenantRow.settings, {}),
    timezone: APP_TIMEZONE,
  };

  const tenant: TenantInfo = {
    id: tenantRow.id,
    name: tenantRow.name,
    slug: tenantRow.slug,
    industry: tenantRow.industry,
    status: tenantRow.status,
    settings: tenantSettings,
    trial_ends_at: tenantRow.trial_ends_at,
    plan: tenantRow.plan_name || 'Starter Plan',
    billing_cycle: tenantRow.sub_billing_cycle || 'monthly',
  };

  return { user, tenant, token: rawToken };
}

export async function requireAuth(
  request: Request | NextRequest
): Promise<AuthContext | NextResponse> {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return NextResponse.json({ message: 'Unauthenticated.' }, { status: 401 });
  }
  return ctx;
}

export function hasPermission(user: AuthenticatedUser, permission: string): boolean {
  // Note: super_admin commented out for in-house organization deployment
  if (user.role === 'System Admin' /* || user.role === 'super_admin' */ || user.permissions.includes('*')) {
    return true;
  }
  return user.permissions.includes(permission);
}

export function isSystemAdmin(user: Pick<AuthenticatedUser, 'role'>): boolean {
  // Note: super_admin commented out for in-house organization deployment; System Admin is the highest role
  return user.role === 'System Admin' /* || user.role === 'super_admin' */;
}

/**
 * Returns user IDs in the tenant holding an Admin role (e.g. System Admin).
 */
export async function getAdminUserIds(tenantId: number): Promise<number[]> {
  const rows = await query<{ id: number }>(
    `SELECT DISTINCT u.id
     FROM users u
     LEFT JOIN user_roles ur ON u.id = ur.user_id
     LEFT JOIN roles r ON ur.role_id = r.id
     WHERE u.tenant_id = ?
       AND LOWER(COALESCE(r.name, u.role, '')) IN ('system admin', 'super_admin', 'tenant_admin', 'admin')`,
    [tenantId]
  );
  return rows.map((r) => Number(r.id)).filter((id) => !isNaN(id));
}

export function canAssignChats(user: AuthenticatedUser): boolean {
  return isSystemAdmin(user) || hasPermission(user, 'assign_chats');
}

export function userCanSendCampaigns(
  user: Pick<AuthenticatedUser, 'role' | 'can_send_campaigns' | 'permissions'>
): boolean {
  if (user.role === 'System Admin') {
    return true;
  }
  if (user.can_send_campaigns === false) {
    return false;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes('manage_campaigns');
}

export function userCanManageGroups(
  user: Pick<AuthenticatedUser, 'role' | 'can_send_campaigns' | 'permissions'>
): boolean {
  if (user.role === 'System Admin') {
    return true;
  }
  if (!userCanSendCampaigns(user)) {
    return false;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes('manage_groups');
}

export function userCanManageCampaignAccess(user: AuthenticatedUser): boolean {
  return isSystemAdmin(user);
}

export function userCanBulkImportContacts(user: AuthenticatedUser): boolean {
  return isSystemAdmin(user);
}

export async function requireCampaignAccess(
  request: Request | NextRequest
): Promise<AuthContext | NextResponse> {
  const authOrResponse = await requireAuth(request);
  if (authOrResponse instanceof NextResponse) {
    return authOrResponse;
  }

  if (!userCanSendCampaigns(authOrResponse.user)) {
    return NextResponse.json(
      {
        message: 'Forbidden: Campaign & Contact Groups access has been disabled for your account or role by Admin.',
        code: 'CAMPAIGN_ACCESS_DISABLED',
      },
      { status: 403 }
    );
  }

  return authOrResponse;
}

export async function requireGroupAccess(
  request: Request | NextRequest
): Promise<AuthContext | NextResponse> {
  const authOrResponse = await requireAuth(request);
  if (authOrResponse instanceof NextResponse) {
    return authOrResponse;
  }

  if (!userCanManageGroups(authOrResponse.user)) {
    return NextResponse.json(
      {
        message: 'Forbidden: Contact Groups access has been disabled for your account or role by Admin.',
        code: 'CAMPAIGN_ACCESS_DISABLED',
      },
      { status: 403 }
    );
  }

  return authOrResponse;
}

export async function requirePermission(
  request: Request | NextRequest,
  permission: string
): Promise<AuthContext | NextResponse> {
  const authOrResponse = await requireAuth(request);
  if (authOrResponse instanceof NextResponse) {
    return authOrResponse;
  }

  if (!hasPermission(authOrResponse.user, permission)) {
    return NextResponse.json(
      { message: `Access forbidden. Required permission: ${permission}` },
      { status: 403 }
    );
  }

  return authOrResponse;
}

export async function requireRole(
  request: Request | NextRequest,
  roles: string[]
): Promise<AuthContext | NextResponse> {
  const authOrResponse = await requireAuth(request);
  if (authOrResponse instanceof NextResponse) {
    return authOrResponse;
  }

  const userRole = authOrResponse.user.role;
  // Note: super_admin commented out for in-house organization deployment
  if (!roles.includes(userRole) && userRole !== 'System Admin' /* && userRole !== 'super_admin' */) {
    return NextResponse.json(
      { message: `Access forbidden. Required role: ${roles.join(' or ')}` },
      { status: 403 }
    );
  }

  return authOrResponse;
}

/**
 * Safeguard: Ensure the workspace always maintains at least one active System Admin
 */
export async function ensureSystemAdminAvailable(
  tenantId: number,
  excludingUserId?: number
): Promise<boolean> {
  const adminRole = await queryOne<any>(
    "SELECT id FROM roles WHERE (tenant_id = ? OR tenant_id IS NULL) AND name = 'System Admin' LIMIT 1",
    [tenantId]
  );
  if (!adminRole) return false;

  let sql = `
    SELECT COUNT(DISTINCT u.id) as count
    FROM users u
    LEFT JOIN user_roles ur ON u.id = ur.user_id
    WHERE u.tenant_id = ?
      AND (ur.role_id = ? OR u.role = 'System Admin' /* OR u.role = 'super_admin' OR u.role = 'tenant_admin' - in-house only */)
      AND u.status = 'active'
  `;
  const params: any[] = [tenantId, adminRole.id];

  if (excludingUserId) {
    sql += ' AND u.id != ?';
    params.push(excludingUserId);
  }

  const countRow = await queryOne<{ count: number }>(sql, params);
  return (countRow?.count || 0) > 0;
}

export interface SubordinateUser {
  id: number;
  name: string;
  email: string;
  role: string;
  avatar: string | null;
  team_id?: number | null;
  team_name?: string | null;
}

export async function isLineManager(
  user: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role'>
): Promise<boolean> {
  // System Admins have their own dedicated "All Chats" and "Unassigned Chats" views
  if (isSystemAdmin(user)) {
    return false;
  }
  const roleLower = (user.role || '').toLowerCase();
  if (
    roleLower === 'sales lm' ||
    roleLower === 'sales line manager' ||
    roleLower === 'purchase lm' ||
    roleLower === 'purchase line manager' ||
    roleLower === 'operations head' ||
    roleLower.includes('line manager') ||
    roleLower.includes(' lm') ||
    roleLower.endsWith(' lm') ||
    roleLower.includes('manager') ||
    roleLower.includes('leader') ||
    roleLower.includes('supervisor')
  ) {
    return true;
  }
  const count = await queryOne<{ count: number }>(
    `SELECT (
       (SELECT COUNT(*) FROM teams WHERE tenant_id = ? AND leader_id = ?) +
       (SELECT COUNT(*) FROM users WHERE tenant_id = ? AND status = 'active' AND manager_id = ?)
     ) as count`,
    [user.tenant_id, user.id, user.tenant_id, user.id]
  );
  return (count?.count || 0) > 0;
}

export async function resolveValidatedManagerId(options: {
  tenantId: number;
  roleName: string;
  rawManagerId: unknown;
  fallbackManagerId?: number | null;
  excludeUserId?: number;
  requireWhenAvailable?: boolean;
  dbQuery?: <T = any>(sql: string, params?: any[]) => Promise<T[]>;
}): Promise<{ managerId: number | null; error?: string }> {
  const {
    tenantId,
    roleName,
    rawManagerId,
    fallbackManagerId = null,
    excludeUserId,
    requireWhenAvailable = false,
    dbQuery,
  } = options;

  // System Admin and Operations Head never have a reporting manager
  if (!roleRequiresManager(roleName)) {
    return { managerId: null };
  }

  const execQuery = dbQuery ?? query;

  if (rawManagerId === undefined) {
    const resolvedFallback = fallbackManagerId ?? null;
    if (resolvedFallback === null && requireWhenAvailable) {
      const candidates = await execQuery<{ id: number }>(
        `SELECT id FROM users WHERE tenant_id = ? AND status = 'active' ${excludeUserId ? 'AND id != ?' : ''} LIMIT 1`,
        excludeUserId ? [tenantId, excludeUserId] : [tenantId]
      );
      if (candidates.length > 0) {
        return { managerId: null, error: 'Please select a reporting manager for this role.' };
      }
    }
    return { managerId: resolvedFallback };
  }

  if (rawManagerId === null || rawManagerId === '') {
    if (requireWhenAvailable) {
      const candidates = await execQuery<{ id: number }>(
        `SELECT id FROM users WHERE tenant_id = ? AND status = 'active' ${excludeUserId ? 'AND id != ?' : ''} LIMIT 1`,
        excludeUserId ? [tenantId, excludeUserId] : [tenantId]
      );
      if (candidates.length > 0) {
        return { managerId: null, error: 'Please select a reporting manager for this role.' };
      }
    }
    return { managerId: null };
  }

  const parsedId = Number(rawManagerId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    return { managerId: null, error: 'Please select a valid reporting manager.' };
  }

  if (excludeUserId && parsedId === excludeUserId) {
    return { managerId: null, error: 'A user cannot be their own reporting manager.' };
  }

  const rows = await execQuery<{ id: number; status: string; manager_id: number | null }>(
    'SELECT id, status, manager_id FROM users WHERE id = ? AND tenant_id = ?',
    [parsedId, tenantId]
  );
  const managerRow = rows[0];
  if (!managerRow) {
    return { managerId: null, error: 'Selected reporting manager was not found in this workspace.' };
  }
  if (managerRow.status !== 'active') {
    return { managerId: null, error: 'Selected reporting manager must be an active team member.' };
  }

  if (excludeUserId) {
    let cursor: number | null = managerRow.manager_id ?? null;
    const visited = new Set<number>([parsedId]);
    while (cursor && visited.size < 25) {
      if (cursor === excludeUserId) {
        return { managerId: null, error: 'Circular reporting hierarchy is not allowed.' };
      }
      if (visited.has(cursor)) break;
      visited.add(cursor);
      const ancestorRows = await execQuery<{ manager_id: number | null }>(
        'SELECT manager_id FROM users WHERE id = ? AND tenant_id = ?',
        [cursor, tenantId]
      );
      cursor = ancestorRows[0]?.manager_id ?? null;
    }
  }

  return { managerId: managerRow.id };
}

export async function isTeamLeader(user: AuthenticatedUser): Promise<boolean> {
  return isLineManager(user);
}

export interface ActiveHierarchyUserRow {
  id: number;
  name: string;
  email: string;
  role: string;
  avatar: string | null;
  team_id: number | null;
  manager_id: number | null;
  team_name: string | null;
}

export interface LedTeamRow {
  id: number;
  name: string;
  leader_id: number | null;
}

export async function fetchActiveHierarchyUsers(tenantId: number): Promise<{
  activeUsers: ActiveHierarchyUserRow[];
  ledTeams: LedTeamRow[];
}> {
  const [activeUsers, ledTeams] = await Promise.all([
    query<ActiveHierarchyUserRow>(
      `SELECT u.id, u.name, u.email,
              COALESCE(primary_role.name, r.name, u.role) as role,
              u.avatar, u.team_id, u.manager_id, tm.name as team_name
       FROM users u
       LEFT JOIN roles primary_role ON primary_role.id = u.role_id
         AND (primary_role.tenant_id = u.tenant_id OR primary_role.tenant_id IS NULL)
       LEFT JOIN roles r ON r.id = (
         SELECT MIN(ur.role_id)
         FROM user_roles ur
         JOIN roles ar ON ar.id = ur.role_id
         WHERE ur.user_id = u.id
           AND (ar.tenant_id = u.tenant_id OR ar.tenant_id IS NULL)
       )
       LEFT JOIN teams tm ON u.team_id = tm.id
       WHERE u.tenant_id = ? AND u.status = 'active'
       ORDER BY u.name ASC`,
      [tenantId]
    ),
    query<LedTeamRow>(
      'SELECT id, name, leader_id FROM teams WHERE tenant_id = ? AND leader_id IS NOT NULL',
      [tenantId]
    ),
  ]);
  return { activeUsers, ledTeams };
}

export function computeSubordinatesFromUsers(
  activeUsers: ActiveHierarchyUserRow[],
  allLedTeams: LedTeamRow[],
  rootUserId: number,
  rootRoleName: string
): SubordinateUser[] {
  if (rootRoleName === 'System Admin') {
    return activeUsers
      .filter((u) => Number(u.id) !== Number(rootUserId))
      .map((u) => ({
        id: Number(u.id),
        name: u.name,
        email: u.email,
        role: u.role || 'User',
        avatar: u.avatar,
        team_id: u.team_id,
        team_name: u.team_name || null,
      }));
  }

  const ledTeams = allLedTeams.filter((t) => Number(t.leader_id) === Number(rootUserId));
  const ledTeamIds = new Set<number>(ledTeams.map((t) => Number(t.id)));
  const teamNameById = new Map<number, string>(ledTeams.map((t) => [Number(t.id), t.name]));

  const roleLower = (rootRoleName || '').trim().toLowerCase();
  const isSalesManagerRole =
    roleLower === 'sales lm' ||
    roleLower === 'sales line manager' ||
    (roleLower.includes('sales') &&
      (roleLower.includes('manager') || roleLower.includes('lm') || roleLower.includes('leader')));
  const isPurchaseManagerRole =
    roleLower === 'purchase lm' ||
    roleLower === 'purchase line manager' ||
    (roleLower.includes('purchase') &&
      (roleLower.includes('manager') || roleLower.includes('lm') || roleLower.includes('leader')));

  const targetRoleSet = new Set<string>();
  if (isSalesManagerRole) {
    ['sales exec', 'sales executive', 'sales agent', 'sales_agent', 'sales representative'].forEach((n) =>
      targetRoleSet.add(n)
    );
  } else if (isPurchaseManagerRole) {
    [
      'purchase exec',
      'purchase executive',
      'purchase agent',
      'purchase_agent',
      'purchase representative',
    ].forEach((n) => targetRoleSet.add(n));
  } else if (roleLower === 'operations head') {
    [
      'sales lm',
      'sales line manager',
      'purchase lm',
      'purchase line manager',
      'sales exec',
      'sales executive',
      'sales agent',
      'sales_agent',
      'sales representative',
      'purchase exec',
      'purchase executive',
      'purchase agent',
      'purchase_agent',
      'purchase representative',
    ].forEach((n) => targetRoleSet.add(n));
  }

  const subordinatesMap = new Map<number, SubordinateUser>();
  const queue: number[] = [];

  const toSub = (u: ActiveHierarchyUserRow): SubordinateUser => ({
    id: Number(u.id),
    name: u.name,
    email: u.email,
    role: u.role || 'Agent',
    avatar: u.avatar,
    team_id: u.team_id,
    team_name: u.team_name || (u.team_id ? teamNameById.get(Number(u.team_id)) || null : null),
  });

  for (const u of activeUsers) {
    const uid = Number(u.id);
    if (uid === Number(rootUserId)) continue;
    // Never treat System Admin or Operations Head as a subordinate of another non-System-Admin user
    if (isManagerExemptRole(u.role)) continue;

    const isDirectReport = u.manager_id !== null && Number(u.manager_id) === Number(rootUserId);
    // Team-leader & role fallbacks apply ONLY when a user has no explicit manager_id assigned
    const hasExplicitManager = u.manager_id !== null && Number(u.manager_id) > 0;
    const isInLedTeam = !hasExplicitManager && u.team_id !== null && ledTeamIds.has(Number(u.team_id));
    const matchesDeptRole = !hasExplicitManager && targetRoleSet.has(String(u.role || '').trim().toLowerCase());

    if (isDirectReport || isInLedTeam || matchesDeptRole) {
      subordinatesMap.set(uid, toSub(u));
      queue.push(uid);
    }
  }

  // Recursive BFS traversal down manager_id chains for multi-level hierarchies
  while (queue.length > 0) {
    const currentMgrId = queue.shift()!;
    for (const u of activeUsers) {
      const uid = Number(u.id);
      if (uid === Number(rootUserId) || subordinatesMap.has(uid)) continue;
      if (isManagerExemptRole(u.role)) continue;
      if (u.manager_id !== null && Number(u.manager_id) === currentMgrId) {
        subordinatesMap.set(uid, toSub(u));
        queue.push(uid);
      }
    }
  }

  return Array.from(subordinatesMap.values());
}

async function collectTreeSubordinates(
  tenantId: number,
  rootUserId: number,
  rootRoleName: string
): Promise<SubordinateUser[]> {
  const { activeUsers, ledTeams } = await fetchActiveHierarchyUsers(tenantId);
  return computeSubordinatesFromUsers(activeUsers, ledTeams, rootUserId, rootRoleName);
}

export async function getSubordinates(
  user: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role'>
): Promise<SubordinateUser[]> {
  return collectTreeSubordinates(user.tenant_id, user.id, user.role);
}

export async function getSubordinateUserIds(
  user: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role'>
): Promise<number[]> {
  const subs = await getSubordinates(user);
  return subs.map((s) => s.id);
}

export interface ManagedScope {
  isAdmin: boolean;
  isManager: boolean;
  subordinateIds: number[];
  /** null for unrestricted System Admin; [user.id, ...subordinateIds] for Managers; [user.id] for individual agents */
  visibleUserIds: number[] | null;
}

export async function getManagedScope(
  user: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role' | 'team'>
): Promise<ManagedScope> {
  if (isSystemAdmin(user as AuthenticatedUser)) {
    const allSubs = await getSubordinates(user);
    return {
      isAdmin: true,
      isManager: false,
      subordinateIds: allSubs.map((s) => s.id),
      visibleUserIds: null,
    };
  }

  const lineManager = await isLineManager(user);
  const subs = lineManager ? await getSubordinates(user) : [];
  const subIds = subs.map((s) => s.id);

  if (lineManager || subIds.length > 0) {
    const uniqueIds = Array.from(new Set([Number(user.id), ...subIds]));
    return {
      isAdmin: false,
      isManager: true,
      subordinateIds: subIds,
      visibleUserIds: uniqueIds,
    };
  }

  return {
    isAdmin: false,
    isManager: false,
    subordinateIds: [],
    visibleUserIds: [Number(user.id)],
  };
}

/**
 * Resolves visible user IDs when an optional `manager_id` filter is passed (for Manager View filtering).
 * Returns null if unrestricted (Admin without filter) or empty array if unauthorized filter target.
 */
export async function resolveManagerFilterUserIds(
  user: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role' | 'team'>,
  rawManagerId: string | null | undefined
): Promise<{ userIds: number[] | null; authorized: boolean }> {
  const scope = await getManagedScope(user);
  if (!rawManagerId || rawManagerId === 'all') {
    return { userIds: scope.visibleUserIds, authorized: true };
  }

  const targetMgrId = Number(rawManagerId);
  if (!Number.isInteger(targetMgrId) || targetMgrId <= 0) {
    return { userIds: scope.visibleUserIds, authorized: false };
  }

  if (
    !scope.isAdmin &&
    targetMgrId !== Number(user.id) &&
    !scope.subordinateIds.includes(targetMgrId)
  ) {
    return { userIds: [], authorized: false };
  }

  const mgrRow = await queryOne<{ id: number; role: string }>(
    `SELECT u.id, COALESCE(primary_role.name, u.role) as role
     FROM users u
     LEFT JOIN roles primary_role ON primary_role.id = u.role_id
     WHERE u.id = ? AND u.tenant_id = ? AND u.status = 'active'`,
    [targetMgrId, user.tenant_id]
  );

  if (!mgrRow) {
    return { userIds: [], authorized: false };
  }

  const subs = await collectTreeSubordinates(user.tenant_id, mgrRow.id, mgrRow.role);
  return {
    userIds: Array.from(new Set([mgrRow.id, ...subs.map((s) => s.id)])),
    authorized: true,
  };
}

export async function userCanAccessConversation(
  user: AuthenticatedUser,
  conversation: { id: number; assigned_user_id: number | null }
): Promise<boolean> {
  if (isSystemAdmin(user)) {
    return true;
  }
  if (conversation.assigned_user_id === user.id) {
    return true;
  }

  // Check shared users
  const shared = await queryOne(
    'SELECT id FROM conversation_user WHERE conversation_id = ? AND user_id = ?',
    [conversation.id, user.id]
  );
  if (shared) {
    return true;
  }

  // Down the line team / manager hierarchy check
  if (conversation.assigned_user_id) {
    const subordinates = await getSubordinateUserIds(user);
    if (subordinates.includes(conversation.assigned_user_id)) {
      return true;
    }
  }

  // Unassigned chats: restricted to top-level non-scoped administrators with explicit chat assignment permission
  if (conversation.assigned_user_id === null) {
    if (!isDepartmentScopedUser(user) && canAssignChats(user)) {
      return true;
    }
  }

  return false;
}

export type DepartmentScope = 'admin' | 'sales' | 'purchase';

/**
 * Classifies a workspace user into Admin, Sales, or Purchase department scope.
 * Sales & Purchase users are scoped in contacts, templates, team, and settings views.
 */
export function getUserDepartmentScope(user: Pick<AuthenticatedUser, 'role' | 'team'>): DepartmentScope {
  const roleName = user.role || '';
  if (roleName === 'System Admin' || roleName === 'tenant_admin' || roleName === 'super_admin') {
    return 'admin';
  }

  const roleLower = roleName.toLowerCase();
  const teamLower = (user.team?.name || '').toLowerCase();

  if (roleLower.includes('sales') || teamLower === 'sales') {
    return 'sales';
  }
  if (roleLower.includes('purchase') || teamLower === 'purchase') {
    return 'purchase';
  }
  if (roleLower === 'operations head' || teamLower === 'admin') {
    return 'admin';
  }

  return 'sales';
}

export function isAdminUser(user: Pick<AuthenticatedUser, 'role'> | null | undefined): boolean {
  if (!user) return false;
  return (
    user.role === 'System Admin' ||
    user.role === 'Super Admin' ||
    user.role === 'tenant_admin' ||
    user.role === 'super_admin'
  );
}

export function sanitizeTemplateForUser<T extends { meta_template_id?: string | null }>(
  template: T,
  user: Pick<AuthenticatedUser, 'role'> | null | undefined
): T {
  if (isAdminUser(user)) return template;
  return {
    ...template,
    meta_template_id: null,
  };
}

export function isDepartmentScopedUser(user: Pick<AuthenticatedUser, 'role' | 'team'>): boolean {
  return getUserDepartmentScope(user) !== 'admin';
}

/**
 * Returns a parameterized SQL predicate restricting contacts to those created by
 * or allotted to the user (owner_id or assigned/shared inbox conversation) when scoped.
 */
export function buildCreatorVisibilityConditionForIds(
  userIds: number[] | null,
  columnSql = 'created_by'
): { sql: string; params: any[] } {
  if (userIds === null) {
    return { sql: '1=1', params: [] };
  }
  if (userIds.length === 0) {
    return { sql: '1=0', params: [] };
  }
  return {
    sql: `${columnSql} IN (${userIds.map(() => '?').join(',')})`,
    params: [...userIds],
  };
}

export function buildContactVisibilityConditionForIds(
  userIds: number[] | null,
  alias = 'c'
): { sql: string; params: any[] } {
  if (userIds === null) {
    return { sql: '1=1', params: [] };
  }
  if (userIds.length === 0) {
    return { sql: '1=0', params: [] };
  }

  const placeholders = userIds.map(() => '?').join(',');
  return {
    sql: `(
      ${alias}.created_by IN (${placeholders})
      OR ${alias}.owner_id IN (${placeholders})
      OR EXISTS (
        SELECT 1 FROM conversations cv
        WHERE cv.contact_id = ${alias}.id
          AND cv.tenant_id = ${alias}.tenant_id
          AND (
            cv.assigned_user_id IN (${placeholders})
            OR EXISTS (
              SELECT 1 FROM conversation_user cu
              WHERE cu.conversation_id = cv.id AND cu.user_id IN (${placeholders})
            )
          )
      )
    )`,
    params: [...userIds, ...userIds, ...userIds, ...userIds],
  };
}

/**
 * Returns a parameterized SQL predicate restricting contacts to the user's managed team
 * (self + subordinate hierarchy for managers, or self only for regular agents).
 */
export async function getContactVisibilityCondition(
  user: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role' | 'team'>,
  alias = 'c',
  overrideUserIds?: number[] | null
): Promise<{ sql: string; params: any[] }> {
  if (overrideUserIds !== undefined) {
    return buildContactVisibilityConditionForIds(overrideUserIds, alias);
  }
  const scope = await getManagedScope(user);
  return buildContactVisibilityConditionForIds(scope.visibleUserIds, alias);
}

/**
 * Synchronous single-user fallback kept for backwards compatibility; prefer getContactVisibilityCondition.
 */
export function buildContactVisibilityCondition(
  user: Pick<AuthenticatedUser, 'id' | 'role' | 'team'>,
  alias = 'c'
): { sql: string; params: any[] } {
  if (!isDepartmentScopedUser(user)) {
    return { sql: '1=1', params: [] };
  }
  return buildContactVisibilityConditionForIds([Number(user.id)], alias);
}

/**
 * Checks whether the authenticated user (or their managed subordinates) can view/access a specific contact record.
 */
export async function userCanAccessContact(
  user: AuthenticatedUser,
  contactId: number
): Promise<boolean> {
  const vis = await getContactVisibilityCondition(user, 'c');
  if (vis.sql === '1=1') {
    const row = await queryOne(
      'SELECT id FROM contacts WHERE id = ? AND tenant_id = ? LIMIT 1',
      [contactId, user.tenant_id]
    );
    return Boolean(row);
  }

  const row = await queryOne(
    `SELECT c.id FROM contacts c WHERE c.id = ? AND c.tenant_id = ? AND ${vis.sql} LIMIT 1`,
    [contactId, user.tenant_id, ...vis.params]
  );
  return Boolean(row);
}

/**
 * Checks if a user can access/manage a creator-owned entity (campaign, template, etc.).
 * System Admin can access all; Managers can access self + subordinates; regular users self only.
 */
export async function userCanManageOwnedResource(
  user: Pick<AuthenticatedUser, 'id' | 'tenant_id' | 'role' | 'team'>,
  creatorId: number | null | undefined
): Promise<boolean> {
  const scope = await getManagedScope(user);
  if (scope.visibleUserIds === null) {
    return true;
  }
  if (!creatorId) {
    return false;
  }
  return scope.visibleUserIds.includes(Number(creatorId));
}

/**
 * Resolves `owner_id` allotment on contact create/update.
 * - System Admin / non-scoped Admin can allot to any active tenant user (or null).
 * - Managers can allot only to themselves or their managed subordinates.
 * - Regular agents keep their default owner unless unchanged.
 */
export async function resolveAllowedContactOwnerId(
  user: AuthenticatedUser,
  rawOwnerId: unknown,
  defaultOwnerId: number | null
): Promise<{ ownerId: number | null; error?: string; status?: number }> {
  if (rawOwnerId === undefined) {
    return { ownerId: defaultOwnerId };
  }

  const scope = await getManagedScope(user);
  const canAllotUnrestricted = scope.isAdmin || !isDepartmentScopedUser(user);

  if (!canAllotUnrestricted && !scope.isManager) {
    return { ownerId: defaultOwnerId };
  }

  if (rawOwnerId === null || rawOwnerId === '') {
    if (!canAllotUnrestricted) {
      return {
        ownerId: defaultOwnerId,
        error: 'Managers must allot team contacts to themselves or a team member.',
        status: 422,
      };
    }
    return { ownerId: null };
  }

  const targetOwnerId = Number(rawOwnerId);
  if (!Number.isInteger(targetOwnerId) || targetOwnerId <= 0) {
    return { ownerId: defaultOwnerId, error: 'Selected allotted user is invalid.', status: 422 };
  }

  const targetOwner = await queryOne<{ id: number; status: string }>(
    'SELECT id, status FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
    [targetOwnerId, user.tenant_id]
  );
  if (!targetOwner || targetOwner.status !== 'active') {
    return {
      ownerId: defaultOwnerId,
      error: 'Selected allotted user was not found in this workspace.',
      status: 422,
    };
  }

  if (!scope.isAdmin && scope.visibleUserIds && !scope.visibleUserIds.includes(targetOwner.id)) {
    return {
      ownerId: defaultOwnerId,
      error: 'Forbidden: You can only allot contacts to yourself or your team members.',
      status: 403,
    };
  }

  return { ownerId: targetOwner.id };
}

/**
 * Authorizes conversation assignment / share operations for System Admin,
 * top-level Admins, Managers (strictly within their team), and chat owners (for share/tag).
 */
export async function authorizeConversationRouting(options: {
  user: AuthenticatedUser;
  conversation: { assigned_user_id: number | null };
  targetUserIds: Array<number | null>;
  allowNullTarget?: boolean;
  allowSelfShare?: boolean;
}): Promise<{ allowed: boolean; error?: string; status?: number }> {
  const { user, conversation, targetUserIds, allowNullTarget = false, allowSelfShare = false } = options;
  const scope = await getManagedScope(user);
  const unrestricted = scope.isAdmin || (!isDepartmentScopedUser(user) && canAssignChats(user));

  if (!unrestricted) {
    const isTeamManagedChat =
      scope.isManager &&
      conversation.assigned_user_id !== null &&
      Boolean(scope.visibleUserIds?.includes(Number(conversation.assigned_user_id)));
    const isOwnShare = allowSelfShare && conversation.assigned_user_id === user.id;

    if (!isTeamManagedChat && !isOwnShare) {
      return {
        allowed: false,
        error:
          conversation.assigned_user_id === null
            ? 'Only System Admin or authorized administrators can route unassigned chats.'
            : 'Forbidden: You can only assign or manage conversations within your team.',
        status: 403,
      };
    }

    const allowedTargets = new Set<number>(
      isTeamManagedChat && scope.visibleUserIds ? scope.visibleUserIds : [user.id]
    );
    for (const targetId of targetUserIds) {
      if (targetId === null) {
        if (!allowNullTarget) {
          return {
            allowed: false,
            error: 'Forbidden: Only System Admin can unassign conversations to the Admin Queue.',
            status: 403,
          };
        }
        continue;
      }
      if (!allowedTargets.has(Number(targetId)) && !isTeamManagedChat) {
        // Regular agent tagging peer: keep existing behavior ONLY when sharing inside tenant;
        // managers assign/route strictly within their own team.
        continue;
      }
      if (isTeamManagedChat && !allowedTargets.has(Number(targetId))) {
        return {
          allowed: false,
          error: 'Forbidden: Managers can only assign or share chats within their own team.',
          status: 403,
        };
      }
    }
  }

  return { allowed: true };
}
