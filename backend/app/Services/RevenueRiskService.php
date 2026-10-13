<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\Deal;
use App\Models\Task;
use Carbon\Carbon;
use Illuminate\Support\Collection;

class RevenueRiskService
{
    /**
     * Compute comprehensive revenue at risk metrics for a tenant.
     *
     * @param int $tenantId
     * @return array
     */
    public static function calculate(int $tenantId): array
    {
        // 1. Unassigned open deals with value > 0
        $unassignedDeals = Deal::where('tenant_id', $tenantId)
            ->where('status', 'open')
            ->whereNull('user_id')
            ->with(['contact', 'stage'])
            ->get();

        $unassignedRiskAmount = $unassignedDeals->sum('value');

        // 2. Deals in Quotation / Negotiation stages without any task or follow-up in the next 48h
        $now = Carbon::now();
        $stalledDeals = Deal::where('tenant_id', $tenantId)
            ->where('status', 'open')
            ->whereHas('stage', function ($q) {
                $q->where('name', 'like', '%Quote%')
                  ->orWhere('name', 'like', '%Negotiat%')
                  ->orWhere('name', 'like', '%Quotation%');
            })
            ->whereDoesntHave('tasks', function ($q) use ($now) {
                $q->where('status', 'pending')
                  ->where('due_date', '>=', $now);
            })
            ->with(['contact', 'stage', 'user'])
            ->get();

        $stalledRiskAmount = $stalledDeals->sum('value');

        // 3. Contacts with overdue follow-up tasks
        $overdueTasks = Task::where('tenant_id', $tenantId)
            ->where('status', 'pending')
            ->where('due_date', '<', $now)
            ->with(['contact', 'deal', 'assignedUser'])
            ->get();

        $totalRisk = $unassignedRiskAmount + $stalledRiskAmount;

        // Build list of actionable opportunities
        $opportunities = new Collection();

        foreach ($unassignedDeals as $deal) {
            $opportunities->push([
                'id' => 'deal-' . $deal->id,
                'type' => 'unassigned_deal',
                'title' => $deal->title,
                'value' => (float) $deal->value,
                'currency' => $deal->currency,
                'contact_name' => $deal->contact?->name ?? 'Unknown',
                'contact_phone' => $deal->contact?->phone ?? '',
                'reason' => 'High-value opportunity currently has no assigned owner.',
                'action_label' => 'Assign Agent',
                'deal_id' => $deal->id,
                'contact_id' => $deal->contact_id,
            ]);
        }

        foreach ($stalledDeals as $deal) {
            if (!$unassignedDeals->contains('id', $deal->id)) {
                $opportunities->push([
                    'id' => 'stalled-' . $deal->id,
                    'type' => 'stalled_quotation',
                    'title' => $deal->title,
                    'value' => (float) $deal->value,
                    'currency' => $deal->currency,
                    'contact_name' => $deal->contact?->name ?? 'Unknown',
                    'contact_phone' => $deal->contact?->phone ?? '',
                    'reason' => 'Quotation/Negotiation has had no scheduled follow-up.',
                    'action_label' => 'Create Follow-Up',
                    'deal_id' => $deal->id,
                    'contact_id' => $deal->contact_id,
                ]);
            }
        }

        return [
            'total_revenue_at_risk' => (float) $totalRisk,
            'unassigned_deals_count' => $unassignedDeals->count(),
            'stalled_quotations_count' => $stalledDeals->count(),
            'overdue_followups_count' => $overdueTasks->count(),
            'summary_bullets' => [
                "{$unassignedDeals->count()} high-value leads/deals currently unassigned.",
                "{$stalledDeals->count()} quotations have had no follow-up scheduled.",
                "{$overdueTasks->count()} customer follow-ups are overdue.",
            ],
            'opportunities' => $opportunities->values()->all(),
        ];
    }
}
