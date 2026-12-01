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
