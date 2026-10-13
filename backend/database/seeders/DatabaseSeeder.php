<?php

namespace Database\Seeders;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Deal;
use App\Models\Message;
use App\Models\Pipeline;
use App\Models\PipelineStage;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Tag;
use App\Models\Task;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WhatsAppAccount;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // 1. Subscription Plans
        $starter = Plan::create([
            'name' => 'Starter Plan',
            'slug' => 'starter',
            'price' => 2499,
            'billing_cycle' => 'monthly',
            'max_users' => 5,
            'max_contacts' => 2500,
            'max_messages' => 10000,
            'has_campaigns' => true,
            'has_ai' => false,
            'has_reports' => true,
            'storage_limit_mb' => 1024,
        ]);

        Plan::create([
            'name' => 'Professional Growth',
            'slug' => 'growth',
            'price' => 5999,
            'billing_cycle' => 'monthly',
            'max_users' => 15,
            'max_contacts' => 10000,
            'max_messages' => 50000,
            'has_campaigns' => true,
            'has_ai' => true,
            'has_reports' => true,
            'storage_limit_mb' => 5120,
        ]);

        // 2. Platform Super Admin (no tenant_id)
        User::create([
            'tenant_id' => null,
            'name' => 'SaaS Super Admin',
            'email' => 'superadmin@platform.com',
            'password' => Hash::make('password123'),
            'role' => 'super_admin',
            'status' => 'active',
        ]);

        // 3. Demo Tenant: ABC Technologies
        $tenant = Tenant::create([
            'name' => 'ABC Technologies',
            'slug' => 'abc-technologies',
            'industry' => 'IT & Electronics',
            'status' => 'active',
            'trial_ends_at' => Carbon::now()->addDays(30),
        ]);

        Subscription::create([
            'tenant_id' => $tenant->id,
            'plan_id' => $starter->id,
            'status' => 'active',
            'starts_at' => Carbon::now()->subDays(5),
            'ends_at' => Carbon::now()->addDays(25),
        ]);

        // 4. Demo Tenant Users
        $admin = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Vikram Malhotra (Admin)',
            'email' => 'admin@abctech.com',
            'password' => Hash::make('password123'),
            'role' => 'tenant_admin',
            'status' => 'active',
            'phone' => '+919876543210',
        ]);

        $agent = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Rahul Sharma (Sales Agent)',
            'email' => 'agent@abctech.com',
            'password' => Hash::make('password123'),
            'role' => 'agent',
            'status' => 'active',
            'phone' => '+919876543211',
        ]);

        // 5. Connect Demo WhatsApp Account
        WhatsAppAccount::create([
            'tenant_id' => $tenant->id,
            'phone_number_id' => '1092837465',
            'whatsapp_business_account_id' => '9988776655',
            'display_phone_number' => '+91 98765 00000',
            'encrypted_access_token' => 'EAAG...sample_token',
            'webhook_verify_token' => 'inerakt_webhook_secret_token',
            'status' => 'connected',
            'connected_at' => Carbon::now()->subDays(10),
        ]);

        // 6. Default Sales Pipeline & Stages
        $pipeline = Pipeline::create([
            'tenant_id' => $tenant->id,
            'name' => 'B2B Sales Pipeline',
            'is_default' => true,
        ]);

        $stageLead = PipelineStage::create(['tenant_id' => $tenant->id, 'pipeline_id' => $pipeline->id, 'name' => 'New Lead', 'order' => 1, 'color' => '#3B82F6']);
        $stageQualified = PipelineStage::create(['tenant_id' => $tenant->id, 'pipeline_id' => $pipeline->id, 'name' => 'Qualified', 'order' => 2, 'color' => '#6366F1']);
        $stageQuote = PipelineStage::create(['tenant_id' => $tenant->id, 'pipeline_id' => $pipeline->id, 'name' => 'Quotation Sent', 'order' => 3, 'color' => '#F59E0B']);
        $stageNegotiation = PipelineStage::create(['tenant_id' => $tenant->id, 'pipeline_id' => $pipeline->id, 'name' => 'Negotiation', 'order' => 4, 'color' => '#EC4899']);
        $stageWon = PipelineStage::create(['tenant_id' => $tenant->id, 'pipeline_id' => $pipeline->id, 'name' => 'Won', 'order' => 5, 'color' => '#10B981']);
        $stageLost = PipelineStage::create(['tenant_id' => $tenant->id, 'pipeline_id' => $pipeline->id, 'name' => 'Lost', 'order' => 6, 'color' => '#EF4444']);

        // 7. Tags
        $tagHVI = Tag::create(['tenant_id' => $tenant->id, 'name' => 'High Value', 'color' => '#EF4444']);
        $tagPricing = Tag::create(['tenant_id' => $tenant->id, 'name' => 'Pricing Enquiry', 'color' => '#F59E0B']);
        $tagUrgent = Tag::create(['tenant_id' => $tenant->id, 'name' => 'Urgent Delivery', 'color' => '#8B5CF6']);

        // 8. Contact 1: Rajesh Mehra (Active Window - High Intent)
        $contact1 = Contact::create([
            'tenant_id' => $tenant->id,
            'owner_id' => $agent->id,
            'name' => 'Rajesh Mehra',
            'phone' => '+919811122233',
            'email' => 'rajesh@techcorp.in',
            'company' => 'TechCorp Enterprises',
            'location' => 'Mumbai, India',
            'status' => 'lead',
            'lead_score' => 85,
            'lead_category' => 'hot',
            'source' => 'WhatsApp Inbound',
            'last_interaction_at' => Carbon::now()->subMinutes(15),
        ]);
        $contact1->tags()->attach([$tagHVI->id, $tagPricing->id]);

        $conv1 = Conversation::create([
            'tenant_id' => $tenant->id,
            'contact_id' => $contact1->id,
            'assigned_user_id' => $agent->id,
            'status' => 'open',
            'last_message_at' => Carbon::now()->subMinutes(15),
            'window_expires_at' => Carbon::now()->addHours(23)->addMinutes(45), // 🟢 ACTIVE 24H WINDOW
            'unread_count' => 1,
        ]);

        Message::create([
            'tenant_id' => $tenant->id,
            'conversation_id' => $conv1->id,
            'sender_id' => null,
            'direction' => 'inbound',
            'message_type' => 'text',
            'message' => 'Hi Vikram, we need 250 Dell Latitude laptops for our new Mumbai office. Can you share best bulk pricing?',
            'status' => 'delivered',
            'created_at' => Carbon::now()->subMinutes(20),
        ]);

        Message::create([
            'tenant_id' => $tenant->id,
            'conversation_id' => $conv1->id,
            'sender_id' => $agent->id,
            'direction' => 'outbound',
            'message_type' => 'text',
            'message' => 'Hello Rajesh! Great to hear from you. We have stock ready. The standard quote for 250 units is ₹18,500 each. Delivery within 48 hours.',
            'status' => 'read',
            'created_at' => Carbon::now()->subMinutes(18),
        ]);

        Message::create([
            'tenant_id' => $tenant->id,
            'conversation_id' => $conv1->id,
            'sender_id' => null,
            'direction' => 'inbound',
            'message_type' => 'text',
            'message' => 'Can you make it ₹17,800 if we confirm the purchase order today?',
            'status' => 'delivered',
            'created_at' => Carbon::now()->subMinutes(15),
        ]);

        Message::create([
            'tenant_id' => $tenant->id,
            'conversation_id' => $conv1->id,
            'sender_id' => $agent->id,
            'direction' => 'outbound',
            'message_type' => 'note',
            'message' => '@Vikram Malhotra Please approve 4% margin discount for TechCorp PO today.',
            'status' => 'sent',
            'is_internal_note' => true,
            'created_at' => Carbon::now()->subMinutes(10),
        ]);

        // Deal 1 (Won opportunity / active)
        Deal::create([
            'tenant_id' => $tenant->id,
            'pipeline_id' => $pipeline->id,
            'stage_id' => $stageNegotiation->id,
            'contact_id' => $contact1->id,
            'user_id' => $agent->id,
            'title' => '250 Dell Latitude 5440 Bulk PO',
            'value' => 4450000,
            'currency' => 'INR',
            'status' => 'open',
            'expected_close_date' => Carbon::now()->addDays(2),
        ]);

        Task::create([
            'tenant_id' => $tenant->id,
            'contact_id' => $contact1->id,
            'assigned_user_id' => $agent->id,
            'title' => 'Send revised pricing quote of ₹17,800/unit',
            'type' => 'quotation',
            'due_date' => Carbon::now()->addHours(2),
            'priority' => 'urgent',
            'status' => 'pending',
        ]);

        // 9. Contact 2: Priya Sharma (Expiring Soon Window & Revenue at Risk)
        $contact2 = Contact::create([
            'tenant_id' => $tenant->id,
            'owner_id' => null, // Unassigned!
            'name' => 'Priya Sharma',
            'phone' => '+919822233344',
            'email' => 'priya@apexlogistics.com',
            'company' => 'Apex Logistics Ltd',
            'location' => 'Delhi, India',
            'status' => 'lead',
            'lead_score' => 70,
            'lead_category' => 'warm',
            'source' => 'WhatsApp Inbound',
            'last_interaction_at' => Carbon::now()->subHours(23)->subMinutes(35),
        ]);
        $contact2->tags()->attach([$tagPricing->id]);

        $conv2 = Conversation::create([
            'tenant_id' => $tenant->id,
            'contact_id' => $contact2->id,
            'assigned_user_id' => null, // UNASSIGNED!
            'status' => 'open',
            'last_message_at' => Carbon::now()->subHours(23)->subMinutes(35),
            'window_expires_at' => Carbon::now()->addMinutes(25), // 🟡 EXPIRES IN 25 MINS!
            'unread_count' => 1,
        ]);

        Message::create([
            'tenant_id' => $tenant->id,
            'conversation_id' => $conv2->id,
            'sender_id' => null,
            'direction' => 'inbound',
            'message_type' => 'text',
            'message' => 'Please provide quotation for barcode scanners and handheld thermal printers (50 sets).',
            'status' => 'delivered',
            'created_at' => Carbon::now()->subHours(23)->subMinutes(35),
        ]);

        // Deal 2 - Unassigned Revenue at Risk!
        Deal::create([
            'tenant_id' => $tenant->id,
            'pipeline_id' => $pipeline->id,
            'stage_id' => $stageLead->id,
            'contact_id' => $contact2->id,
            'user_id' => null, // UNASSIGNED HIGH VALUE
            'title' => '50 Sets Warehouse Scanners & Printers',
            'value' => 1250000,
            'currency' => 'INR',
            'status' => 'open',
            'expected_close_date' => Carbon::now()->addDays(5),
        ]);

        // 10. Contact 3: Amit Patel (Expired 24-hr Window)
        $contact3 = Contact::create([
            'tenant_id' => $tenant->id,
            'owner_id' => $agent->id,
            'name' => 'Amit Patel',
            'phone' => '+919833344455',
            'email' => 'amit@patelind.com',
            'company' => 'Patel Industries',
            'location' => 'Ahmedabad, India',
            'status' => 'customer',
            'lead_score' => 60,
            'lead_category' => 'warm',
            'source' => 'Referral',
            'last_interaction_at' => Carbon::now()->subDays(3),
        ]);

        $conv3 = Conversation::create([
            'tenant_id' => $tenant->id,
            'contact_id' => $contact3->id,
            'assigned_user_id' => $agent->id,
            'status' => 'pending',
            'last_message_at' => Carbon::now()->subDays(3),
            'window_expires_at' => Carbon::now()->subDays(2), // 🔴 EXPIRED WINDOW
            'unread_count' => 0,
        ]);

        Message::create([
            'tenant_id' => $tenant->id,
            'conversation_id' => $conv3->id,
            'sender_id' => $agent->id,
            'direction' => 'outbound',
            'message_type' => 'text',
            'message' => 'Hi Amit, following up on our quotation for the server rack setup.',
            'status' => 'read',
            'created_at' => Carbon::now()->subDays(3),
        ]);

        // Stalled Deal with Overdue Task (Revenue at Risk!)
        $deal3 = Deal::create([
            'tenant_id' => $tenant->id,
            'pipeline_id' => $pipeline->id,
            'stage_id' => $stageQuote->id,
            'contact_id' => $contact3->id,
            'user_id' => $agent->id,
            'title' => 'Data Center Server Rack Setup',
            'value' => 592000,
            'currency' => 'INR',
            'status' => 'open',
            'expected_close_date' => Carbon::now()->subDays(1),
        ]);

        Task::create([
            'tenant_id' => $tenant->id,
            'contact_id' => $contact3->id,
            'deal_id' => $deal3->id,
            'assigned_user_id' => $agent->id,
            'title' => 'Follow up on Server Rack Quotation (3 days no reply)',
            'type' => 'follow_up',
            'due_date' => Carbon::now()->subDays(1), // OVERDUE!
            'priority' => 'high',
            'status' => 'pending',
        ]);
    }
}
