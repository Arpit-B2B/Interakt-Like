import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute, parseJson } from './db';
import { APP_TIMEZONE } from '@/lib/timezone';

export interface AuthenticatedUser {
  id: number;
  tenant_id: number;
  team_id: number | null;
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
            tm.id as team_id_val, tm.name as team_name_val, tm.leader_id as team_leader_id_val
     FROM users u
     LEFT JOIN teams tm ON u.team_id = tm.id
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

  const user: AuthenticatedUser = {
    id: userRow.id,
    tenant_id: tenantId,
    team_id: userRow.team_id,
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

export function isSystemAdmin(user: AuthenticatedUser): boolean {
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

export async function isLineManager(user: AuthenticatedUser): Promise<boolean> {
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
    'SELECT COUNT(*) as count FROM teams WHERE tenant_id = ? AND leader_id = ?',
    [user.tenant_id, user.id]
  );
  return (count?.count || 0) > 0;
}

export async function isTeamLeader(user: AuthenticatedUser): Promise<boolean> {
  return isLineManager(user);
}

export async function getSubordinates(user: AuthenticatedUser): Promise<SubordinateUser[]> {
  const subordinatesMap = new Map<number, SubordinateUser>();

  // 1. Team-based subordinates: teams where user is leader
  const ledTeams = await query<any>(
    'SELECT id, name FROM teams WHERE tenant_id = ? AND leader_id = ?',
    [user.tenant_id, user.id]
  );
  if (ledTeams.length > 0) {
    const teamIds = ledTeams.map((t) => t.id);
    const teamNameById = new Map<number, string>(ledTeams.map((t) => [t.id, t.name]));
    const teamSubordinates = await query<any>(
      `SELECT u.id, u.name, u.email, COALESCE(r.name, u.role) as role, u.avatar, u.team_id
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       WHERE u.tenant_id = ? AND u.status = 'active' AND u.id != ? AND u.team_id IN (${teamIds.map(() => '?').join(',')})`,
      [user.tenant_id, user.id, ...teamIds]
    );
    for (const sub of teamSubordinates) {
      subordinatesMap.set(sub.id, {
        id: sub.id,
        name: sub.name,
        email: sub.email,
        role: sub.role || 'Agent',
        avatar: sub.avatar,
        team_id: sub.team_id,
        team_name: teamNameById.get(sub.team_id) || null,
      });
    }
  }

  // 2. Departmental / Role-based subordinates
  const roleLower = (user.role || '').toLowerCase();
  let targetRoleNames: string[] = [];

  if (roleLower === 'sales lm' || roleLower.includes('sales')) {
    targetRoleNames = ['Sales Exec', 'Sales Executive', 'Sales Agent', 'sales_agent', 'Sales Representative'];
  } else if (roleLower === 'purchase lm' || roleLower.includes('purchase')) {
    targetRoleNames = ['Purchase Exec', 'Purchase Executive', 'Purchase Agent', 'purchase_agent', 'Purchase Representative'];
  } else if (roleLower === 'operations head') {
    targetRoleNames = [
      'Sales Exec', 'Sales Executive', 'Sales Agent', 'sales_agent', 'Sales Representative',
      'Purchase Exec', 'Purchase Executive', 'Purchase Agent', 'purchase_agent', 'Purchase Representative'
    ];
  } else if (user.role === 'System Admin' /* || user.role === 'super_admin' - in-house deployment */) {
    // System Admin supervises all agents and managers in the organization
    const allUsers = await query<any>(
      `SELECT u.id, u.name, u.email, COALESCE(r.name, u.role) as role, u.avatar, u.team_id, tm.name as team_name
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       LEFT JOIN teams tm ON u.team_id = tm.id
       WHERE u.tenant_id = ? AND u.status = 'active' AND u.id != ?`,
      [user.tenant_id, user.id]
    );
    for (const sub of allUsers) {
      subordinatesMap.set(sub.id, {
        id: sub.id,
        name: sub.name,
        email: sub.email,
        role: sub.role || 'User',
        avatar: sub.avatar,
        team_id: sub.team_id,
        team_name: sub.team_name || null,
      });
    }
  }

  if (targetRoleNames.length > 0) {
    const placeholders = targetRoleNames.map(() => '?').join(',');
    const roleSubordinates = await query<any>(
      `SELECT DISTINCT u.id, u.name, u.email, COALESCE(r.name, u.role) as role, u.avatar, u.team_id, tm.name as team_name
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       LEFT JOIN teams tm ON u.team_id = tm.id
       WHERE u.tenant_id = ? AND u.status = 'active' AND u.id != ?
         AND (u.role IN (${placeholders}) OR r.name IN (${placeholders}))`,
      [user.tenant_id, user.id, ...targetRoleNames, ...targetRoleNames]
    );
    for (const sub of roleSubordinates) {
      subordinatesMap.set(sub.id, {
        id: sub.id,
        name: sub.name,
        email: sub.email,
        role: sub.role || 'Agent',
        avatar: sub.avatar,
        team_id: sub.team_id,
        team_name: sub.team_name || null,
      });
    }
  }

  return Array.from(subordinatesMap.values());
}

export async function getSubordinateUserIds(user: AuthenticatedUser): Promise<number[]> {
  const subs = await getSubordinates(user);
  return subs.map((s) => s.id);
}

export async function userCanAccessConversation(
  user: AuthenticatedUser,
  conversation: { id: number; assigned_user_id: number | null }
): Promise<boolean> {
  if (hasPermission(user, 'view_all_chats')) {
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

  // Down the line team leader hierarchy check
  if (conversation.assigned_user_id) {
    const subordinates = await getSubordinateUserIds(user);
    if (subordinates.includes(conversation.assigned_user_id)) {
      return true;
    }
  }

  // Unassigned chats: restricted to System Admin or users with explicit chat assignment permission
  if (conversation.assigned_user_id === null) {
    if (canAssignChats(user)) {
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
export function buildContactVisibilityCondition(
  user: Pick<AuthenticatedUser, 'id' | 'role' | 'team'>,
  alias = 'c'
): { sql: string; params: any[] } {
  if (!isDepartmentScopedUser(user)) {
    return { sql: '1=1', params: [] };
  }

  return {
    sql: `(
      ${alias}.created_by = ?
      OR ${alias}.owner_id = ?
      OR EXISTS (
        SELECT 1 FROM conversations cv
        WHERE cv.contact_id = ${alias}.id
          AND cv.tenant_id = ${alias}.tenant_id
          AND (
            cv.assigned_user_id = ?
            OR EXISTS (
              SELECT 1 FROM conversation_user cu
              WHERE cu.conversation_id = cv.id AND cu.user_id = ?
            )
          )
      )
    )`,
    params: [user.id, user.id, user.id, user.id],
  };
}

/**
 * Checks whether the authenticated user can view/access a specific contact record.
 */
export async function userCanAccessContact(
  user: AuthenticatedUser,
  contactId: number
): Promise<boolean> {
  if (!isDepartmentScopedUser(user)) {
    const row = await queryOne(
      'SELECT id FROM contacts WHERE id = ? AND tenant_id = ? LIMIT 1',
      [contactId, user.tenant_id]
    );
    return Boolean(row);
  }

  const vis = buildContactVisibilityCondition(user, 'c');
  const row = await queryOne(
    `SELECT c.id FROM contacts c WHERE c.id = ? AND c.tenant_id = ? AND ${vis.sql} LIMIT 1`,
    [contactId, user.tenant_id, ...vis.params]
  );
  return Boolean(row);
}
