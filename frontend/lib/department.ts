import { User } from '@/lib/types';

export type ClientDepartmentScope = 'admin' | 'sales' | 'purchase';

/**
 * Resolves the user's department scope on the client using server-computed
 * department_scope first, with safe role/team fallbacks.
 */
export function getClientDepartmentScope(user: User | null | undefined): ClientDepartmentScope {
  if (!user) return 'sales';
  if (user.department_scope) return user.department_scope;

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

export function isScopedDepartmentUser(user: User | null | undefined): boolean {
  return getClientDepartmentScope(user) !== 'admin';
}

/**
 * Normalize per-user campaign boolean/tinyint values safely.
 */
function hasExplicitUserCampaignRight(user: User | null | undefined): boolean {
  if (!user) return false;
  const raw: unknown = user.can_send_campaigns;
  return raw !== false && raw !== 0 && raw !== '0';
}

/**
 * Whether the user is allowed to use Campaigns (requires Admin OR both
 * per-user campaign right AND role-level `manage_campaigns` permission).
 */
export function canUserSendCampaigns(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'System Admin') return true;
  if (!hasExplicitUserCampaignRight(user)) return false;
  return Array.isArray(user.permissions) && user.permissions.includes('manage_campaigns');
}

/**
 * Whether the user is allowed to view/manage Contact Groups.
 * Hidden automatically when Campaigns are disabled OR `manage_groups` permission is missing.
 */
export function canUserManageGroups(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'System Admin') return true;
  if (!canUserSendCampaigns(user)) return false;
  return Array.isArray(user.permissions) && user.permissions.includes('manage_groups');
}

/**
 * True only for Admin roles (`System Admin`, `Super Admin`, `tenant_admin`, `super_admin`).
 */
export function isAdminUser(user: User | null | undefined): boolean {
  if (!user) return false;
  return (
    user.role === 'System Admin' ||
    user.role === 'Super Admin' ||
    user.role === 'tenant_admin' ||
    user.role === 'super_admin'
  );
}

/**
 * Only System Admin can enable/disable campaign access and view Admin-only usage analytics.
 */
export function canUserManageCampaignAccess(user: User | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'System Admin';
}

/**
 * Only System Admin is allowed to delete contact records.
 */
export function canUserDeleteContacts(user: User | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'System Admin';
}

/**
 * Only System Admin is allowed to bulk import contacts.
 */
export function canUserBulkImportContacts(user: User | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'System Admin';
}

const MANAGER_EXEMPT_ROLES = new Set([
  'system admin',
  'operations head',
  'super admin',
  'tenant_admin',
  'super_admin',
]);

/**
 * System Admin and Operations Head are top-level roles and never have a reporting manager.
 * Every other role supports/requires a manager assignment.
 */
export function isManagerExemptRole(roleName: string | null | undefined): boolean {
  const normalized = String(roleName || '').trim().toLowerCase();
  if (!normalized) return false;
  return MANAGER_EXEMPT_ROLES.has(normalized);
}

export function roleRequiresManager(roleName: string | null | undefined): boolean {
  return Boolean(String(roleName || '').trim()) && !isManagerExemptRole(roleName);
}

/**
 * True when the signed-in user is a non-Admin manager (Operations Head, Line Manager,
 * or any user leading a team / managing direct reports via manager_id).
 */
export function isManagerUser(user: User | null | undefined): boolean {
  if (!user || isAdminUser(user)) return false;
  if (user.is_line_manager) return true;
  if (Array.isArray(user.subordinates) && user.subordinates.length > 0) return true;
  if (Array.isArray(user.led_teams) && user.led_teams.length > 0) return true;
  const roleLower = (user.role || '').trim().toLowerCase();
  return (
    roleLower === 'operations head' ||
    roleLower === 'sales lm' ||
    roleLower === 'purchase lm' ||
    roleLower.includes('line manager') ||
    roleLower.endsWith(' lm') ||
    roleLower.includes('manager') ||
    roleLower.includes('leader')
  );
}

/**
 * Builds dropdown options for Manager-View filtering across Team, Contacts, and Campaigns.
 */
export function buildManagerViewFilterOptions(teamUsers: User[]): Array<{ value: string; label: string }> {
  const activeUsers = teamUsers.filter((u) => u.status !== 'inactive');
  if (activeUsers.length <= 1) return [];

  const referencedManagerIds = new Set<number>(
    activeUsers
      .map((u) => u.manager_id)
      .filter((id): id is number => typeof id === 'number' && id > 0)
  );

  const managers = activeUsers
    .filter((u) => referencedManagerIds.has(u.id) || isManagerUser(u))
    .sort((a, b) => a.name.localeCompare(b.name));

  const members = [...activeUsers].sort((a, b) => a.name.localeCompare(b.name));

  const options: Array<{ value: string; label: string }> = [];
  for (const mgr of managers) {
    options.push({
      value: `manager:${mgr.id}`,
      label: `Manager Team: ${mgr.name} (${mgr.role})`,
    });
  }
  for (const m of members) {
    options.push({
      value: `member:${m.id}`,
      label: `User: ${m.name} (${m.role})`,
    });
  }
  return options;
}
