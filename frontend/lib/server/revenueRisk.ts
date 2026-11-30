import { query, queryOne } from './db';

export interface RevenueRiskOpportunity {
  id: string;
  type: 'unassigned_deal' | 'stalled_quotation';
  title: string;
  value: number;
  currency: string;
  contact_name: string;
  contact_phone: string;
  reason: string;
  action_label: string;
  deal_id?: number;
  contact_id?: number;
}

export interface RevenueRiskData {
  total_revenue_at_risk: number;
  unassigned_deals_count: number;
  stalled_quotations_count: number;
  overdue_followups_count: number;
  summary_bullets: string[];
  opportunities: RevenueRiskOpportunity[];
}

export async function calculateRevenueRisk(tenantId: number): Promise<RevenueRiskData> {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  // 1. Unassigned open deals
  const unassignedDeals = await query<any>(
    `SELECT d.*, c.name as contact_name, c.phone as contact_phone, s.name as stage_name
     FROM deals d
     LEFT JOIN contacts c ON d.contact_id = c.id
     LEFT JOIN pipeline_stages s ON d.stage_id = s.id
     WHERE d.tenant_id = ? AND d.status = 'open' AND d.user_id IS NULL`,
    [tenantId]
  );

  const unassignedRiskAmount = unassignedDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);

  // 2. Stalled Quotation / Negotiation deals without pending tasks in next 48h
  const stalledDeals = await query<any>(
    `SELECT d.*, c.name as contact_name, c.phone as contact_phone, s.name as stage_name
     FROM deals d
     JOIN pipeline_stages s ON d.stage_id = s.id
     LEFT JOIN contacts c ON d.contact_id = c.id
     WHERE d.tenant_id = ? AND d.status = 'open'
       AND (s.name LIKE '%Quote%' OR s.name LIKE '%Negotiat%' OR s.name LIKE '%Quotation%')
       AND NOT EXISTS (
         SELECT 1 FROM tasks t
         WHERE t.deal_id = d.id AND t.status = 'pending' AND t.due_date >= ?
       )`,
    [tenantId, now]
  );

  const stalledRiskAmount = stalledDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);

  // 3. Overdue follow-up tasks
  const overdueTasksCount = await queryOne<{ count: number }>(
    `SELECT COUNT(*) as count FROM tasks
     WHERE tenant_id = ? AND status = 'pending' AND due_date < ?`,
    [tenantId, now]
  );

  const totalRisk = unassignedRiskAmount + stalledRiskAmount;
  const opportunities: RevenueRiskOpportunity[] = [];

  for (const deal of unassignedDeals) {
    opportunities.push({
      id: `deal-${deal.id}`,
      type: 'unassigned_deal',
      title: deal.title,
      value: Number(deal.value || 0),
      currency: deal.currency || 'INR',
      contact_name: deal.contact_name || 'Unknown',
      contact_phone: deal.contact_phone || '',
      reason: 'High-value opportunity currently has no assigned owner.',
      action_label: 'Assign Agent',
      deal_id: deal.id,
      contact_id: deal.contact_id,
    });
  }

  for (const deal of stalledDeals) {
    if (!unassignedDeals.some((u) => u.id === deal.id)) {
      opportunities.push({
        id: `stalled-${deal.id}`,
        type: 'stalled_quotation',
        title: deal.title,
        value: Number(deal.value || 0),
        currency: deal.currency || 'INR',
        contact_name: deal.contact_name || 'Unknown',
        contact_phone: deal.contact_phone || '',
        reason: 'Quotation/Negotiation has had no scheduled follow-up.',
        action_label: 'Create Follow-Up',
        deal_id: deal.id,
        contact_id: deal.contact_id,
      });
    }
  }

  const unassignedCount = unassignedDeals.length;
  const stalledCount = stalledDeals.length;
  const overdueCount = overdueTasksCount?.count || 0;

  return {
    total_revenue_at_risk: totalRisk,
    unassigned_deals_count: unassignedCount,
    stalled_quotations_count: stalledCount,
    overdue_followups_count: overdueCount,
    summary_bullets: [
      `${unassignedCount} high-value leads/deals currently unassigned.`,
      `${stalledCount} quotations have had no follow-up scheduled.`,
      `${overdueCount} customer follow-ups are overdue.`,
    ],
    opportunities,
  };
}
