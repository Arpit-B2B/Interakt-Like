<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Tenant;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SubscriptionController extends Controller
{
    /**
     * Get all available subscription plans with monthly & yearly pricing.
     */
    public function plans(): JsonResponse
    {
        // Enforce the 3 official tiers: Free, Pro, Premium
        $orderedSlugs = ['free', 'pro', 'premium'];
        $plans = Plan::whereIn('slug', $orderedSlugs)
            ->get()
            ->sortBy(function ($plan) use ($orderedSlugs) {
                return array_search($plan->slug, $orderedSlugs);
            })
            ->values()
            ->map(function ($plan) {
            $monthlyAnnualTotal = $plan->price * 12;
            $yearlySavings = $monthlyAnnualTotal > 0 && $plan->price_yearly > 0
                ? round((($monthlyAnnualTotal - $plan->price_yearly) / $monthlyAnnualTotal) * 100)
                : 20;

            return [
                'id' => $plan->id,
                'name' => $plan->name,
                'slug' => $plan->slug,
                'price_monthly' => (float) $plan->price,
                'price_yearly' => (float) $plan->price_yearly,
                'yearly_discount_percent' => $yearlySavings,
                'max_users' => $plan->max_users,
                'max_contacts' => $plan->max_contacts,
                'max_messages' => $plan->max_messages,
                'has_campaigns' => (bool) $plan->has_campaigns,
                'has_ai' => (bool) $plan->has_ai,
                'has_reports' => (bool) $plan->has_reports,
                'has_automations' => (bool) $plan->has_automations,
                'features' => $plan->features ?? [],
            ];
        });

        return response()->json($plans);
    }

    /**
     * Get current tenant subscription status, active plan, and resource usage.
     */
    public function current(Request $request): JsonResponse
    {
        $tenantId = $request->user()->tenant_id;
        $tenant = Tenant::findOrFail($tenantId);

        $subscription = Subscription::where('tenant_id', $tenantId)
            ->with('plan')
            ->latest()
            ->first();

        // Calculate actual usage
        $usersCount = User::where('tenant_id', $tenantId)->count();
        $contactsCount = Contact::where('tenant_id', $tenantId)->count();

        $plan = $subscription?->plan;

        return response()->json([
            'subscription' => $subscription ? [
                'id' => $subscription->id,
                'status' => $subscription->status,
                'billing_cycle' => $subscription->billing_cycle ?? 'monthly',
                'starts_at' => $subscription->starts_at?->toIso8601String(),
                'ends_at' => $subscription->ends_at?->toIso8601String(),
                'trial_ends_at' => $subscription->trial_ends_at?->toIso8601String(),
            ] : null,
            'plan' => $plan ? [
                'id' => $plan->id,
                'name' => $plan->name,
                'slug' => $plan->slug,
                'price_monthly' => (float) $plan->price,
                'price_yearly' => (float) $plan->price_yearly,
                'max_users' => $plan->max_users,
                'max_contacts' => $plan->max_contacts,
                'max_messages' => $plan->max_messages,
                'has_campaigns' => (bool) $plan->has_campaigns,
                'has_ai' => (bool) $plan->has_ai,
                'has_reports' => (bool) $plan->has_reports,
                'has_automations' => (bool) $plan->has_automations,
                'features' => $plan->features ?? [],
            ] : null,
            'usage' => [
                'users' => [
                    'current' => $usersCount,
                    'limit' => $plan?->max_users ?? 5,
                ],
                'contacts' => [
                    'current' => $contactsCount,
                    'limit' => $plan?->max_contacts ?? 2500,
                ],
            ],
        ]);
    }

    /**
     * Switch plan or toggle billing cycle (monthly vs yearly).
     */
    public function switch(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user->role !== 'tenant_admin') {
            return response()->json(['message' => 'Only Tenant Admins can change subscription plans.'], 403);
        }

        $validated = $request->validate([
            'plan_id' => 'required|exists:plans,id',
            'billing_cycle' => 'required|in:monthly,yearly',
        ]);

        $plan = Plan::findOrFail($validated['plan_id']);
        $tenantId = $user->tenant_id;

        $now = Carbon::now();
        $endsAt = $validated['billing_cycle'] === 'yearly'
            ? $now->copy()->addYear()
            : $now->copy()->addMonth();

        $subscription = Subscription::updateOrCreate(
            ['tenant_id' => $tenantId],
            [
                'plan_id' => $plan->id,
                'status' => 'active',
                'billing_cycle' => $validated['billing_cycle'],
                'starts_at' => $now,
                'ends_at' => $endsAt,
                'trial_ends_at' => null,
            ]
        );

        return response()->json([
            'message' => 'Subscription upgraded successfully to ' . $plan->name . ' (' . ucfirst($validated['billing_cycle']) . ')',
            'subscription' => $subscription->load('plan'),
        ]);
    }
}
