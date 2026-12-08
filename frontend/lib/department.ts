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
