import { Plan } from './types';

export type FeatureKey =
  | 'campaigns'
  | 'ai'
  | 'reports'
  | 'automations'
  | 'multi_agent'
  | 'custom_templates'
  | 'audit_logs';

/**
 * Check if the tenant's current plan entitles access to a specific feature.
 * Free: Basic shared inbox, single agent, standard templates.
 * Pro: Multi-agent, quick replies, campaigns, sales pipeline, reports.
 * Premium: All features including AI intelligence, automations, audit logs, unlimited seats.
 */
export function hasEntitlement(
  plan: Partial<Plan> | null | undefined,
  feature: FeatureKey
): boolean {
  if (!plan) return true; // Default fallback to allow standard access if plan is loading

  const slug = plan.slug || 'premium';

  if (slug === 'premium') {
    return true; // Premium has access to everything
  }

  switch (feature) {
    case 'campaigns':
      return Boolean(plan.has_campaigns ?? (slug === 'pro' || slug === 'premium'));
    case 'reports':
      return Boolean(plan.has_reports ?? (slug === 'pro' || slug === 'premium'));
    case 'ai':
      return Boolean(plan.has_ai ?? (slug === 'premium'));
    case 'automations':
      return Boolean(plan.has_automations ?? (slug === 'premium'));
    case 'multi_agent':
      return (plan.max_users ?? 1) > 1;
    case 'audit_logs':
      return slug === 'premium';
    case 'custom_templates':
      return slug === 'pro' || slug === 'premium';
    default:
      return true;
  }
}
