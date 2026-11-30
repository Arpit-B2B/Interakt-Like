<?php

use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Tenant;
use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Free Plan
        $free = Plan::updateOrCreate(
            ['slug' => 'free'],
            [
                'name' => 'Free Plan',
                'price' => 0.00,
                'price_yearly' => 0.00,
                'billing_cycle' => 'monthly',
                'max_users' => 1,
                'max_contacts' => 250,
                'max_messages' => 1000,
                'has_campaigns' => false,
                'has_ai' => false,
                'has_reports' => false,
                'has_automations' => false,
                'storage_limit_mb' => 256,
                'features' => [
                    '1 Dedicated Agent Seat',
                    'Up to 250 Contacts',
                    'Basic Shared WhatsApp Inbox',
                    'Standard Message Templates',
                    'Standard 24h Window Messaging',
                    'Community Support',
                ],
            ]
        );

        // 2. Pro Plan
        $pro = Plan::updateOrCreate(
            ['slug' => 'pro'],
            [
                'name' => 'Pro Plan',
                'price' => 2999.00,
                'price_yearly' => 28990.00,
                'billing_cycle' => 'monthly',
                'max_users' => 5,
                'max_contacts' => 5000,
                'max_messages' => 25000,
                'has_campaigns' => true,
                'has_ai' => false,
                'has_reports' => true,
                'has_automations' => false,
                'storage_limit_mb' => 2048,
                'features' => [
                    '5 Agent Seats Included',
                    'Up to 5,000 Contacts',
                    'Multi-Agent Conversation Assignment',
                    'Quick Replies & Auto-Canned Responses',
                    'Broadcast Campaigns & Metrics',
                    'Sales Pipeline & Deal Tracking',
                    'Standard Analytics & Export Reports',
                    'Priority Email Support',
                ],
            ]
        );

        // 3. Premium Plan (Highest Tier)
        $premium = Plan::updateOrCreate(
            ['slug' => 'premium'],
            [
                'name' => 'Premium Plan',
                'price' => 7999.00,
                'price_yearly' => 76990.00,
                'billing_cycle' => 'monthly',
                'max_users' => 50,
                'max_contacts' => 50000,
                'max_messages' => 250000,
                'has_campaigns' => true,
                'has_ai' => true,
                'has_reports' => true,
                'has_automations' => true,
                'storage_limit_mb' => 10240,
                'features' => [
                    'Unlimited / 50+ Agent Seats',
                    'Up to 50,000+ Contacts',
                    'Full Meta WhatsApp Cloud API Integration',
                    'Automated Round-Robin Routing',
                    'AI-Powered Conversation Intelligence',
                    'Advanced Multi-Stage Sales Pipelines',
                    'Automated Drip Follow-ups & Reminders',
                    'Audit Logs & Enterprise Security',
                    '24/7 Dedicated Support & SLA',
                ],
            ]
        );

        // 4. Set ABC Technologies (and any existing tenant) to Premium — Active
        $tenants = Tenant::all();
        $now = Carbon::now();
        foreach ($tenants as $tenant) {
            Subscription::updateOrCreate(
                ['tenant_id' => $tenant->id],
                [
                    'plan_id' => $premium->id,
                    'status' => 'active',
                    'billing_cycle' => 'yearly',
                    'starts_at' => $now->copy()->subDays(10),
                    'ends_at' => $now->copy()->addYear(),
                    'trial_ends_at' => null,
                ]
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Reversible if needed
    }
};
