<?php

namespace Database\Seeders;

use App\Models\Plan;
use App\Models\Tenant;
use Illuminate\Database\Seeder;

class Phase2Seeder extends Seeder
{
    public function run(): void
    {
        Plan::updateOrCreate(
            ['slug' => 'starter'],
            [
                'name' => 'Starter Plan',
                'price' => 2499,
                'price_yearly' => 23990,
                'billing_cycle' => 'monthly',
                'max_users' => 5,
                'max_contacts' => 2500,
                'max_messages' => 10000,
                'has_campaigns' => true,
                'has_ai' => false,
                'has_reports' => true,
                'has_automations' => false,
                'storage_limit_mb' => 1024,
                'features' => [
                    'Shared WhatsApp Team Inbox',
                    'Up to 5 Agents',
                    '2,500 Contacts',
                    '10,000 Messages / month',
                    'Basic CRM Pipeline',
                    '24-Hour WhatsApp Window Alerts',
                    'Customer 360 Profile'
                ]
            ]
        );

        Plan::updateOrCreate(
            ['slug' => 'growth'],
            [
                'name' => 'Professional Growth',
                'price' => 5999,
                'price_yearly' => 57590,
                'billing_cycle' => 'monthly',
                'max_users' => 15,
                'max_contacts' => 10000,
                'max_messages' => 50000,
                'has_campaigns' => true,
                'has_ai' => true,
                'has_reports' => true,
                'has_automations' => true,
                'storage_limit_mb' => 5120,
                'features' => [
                    'All Starter Features',
                    'Up to 15 Agents',
                    '10,000 Contacts',
                    '50,000 Messages / month',
                    'Multi-Agent Chat Tagging & Sharing',
                    'Broadcast Campaigns & Templates',
                    'Revenue at Risk Analytics',
                    'Custom Roles & Granular Permissions',
                    'Priority WhatsApp Routing'
                ]
            ]
        );

        Plan::updateOrCreate(
            ['slug' => 'enterprise'],
            [
                'name' => 'Enterprise Scale',
                'price' => 12999,
                'price_yearly' => 124790,
                'billing_cycle' => 'monthly',
                'max_users' => 999,
                'max_contacts' => 100000,
                'max_messages' => 500000,
                'has_campaigns' => true,
                'has_ai' => true,
                'has_reports' => true,
                'has_automations' => true,
                'storage_limit_mb' => 20480,
                'features' => [
                    'All Growth Features',
                    'Unlimited Agents & Teams',
                    '100,000 Contacts',
                    'Unlimited WhatsApp Messages',
                    'AI Conversation Intelligence & Summaries',
                    'Custom Webhook & CRM Integrations',
                    'Dedicated Account Manager',
                    '24/7 Enterprise SLA Support',
                    'Full Security & Audit Logs'
                ]
            ]
        );

        $tenant = Tenant::first();
        if ($tenant) {
            $tenant->update([
                'settings' => [
                    'logo_url' => 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=128&auto=format&fit=crop&q=80',
                    'currency' => 'INR',
                    'timezone' => 'Asia/Kolkata',
                    'support_email' => 'support@abctech.com',
                    'support_phone' => '+91 98765 43210',
                    'business_hours' => [
                        'start' => '09:00',
                        'end' => '19:00',
                        'days' => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
                    ],
                    'auto_assign' => 'manual'
                ]
            ]);
        }
    }
}
