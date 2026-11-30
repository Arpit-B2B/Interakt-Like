<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class Phase2FeatureTest extends TestCase
{
    use RefreshDatabase;

    protected Tenant $tenant;
    protected User $admin;
    protected User $agent;
    protected Plan $starterPlan;
    protected Plan $growthPlan;

    protected function setUp(): void
    {
        parent::setUp();

        $this->starterPlan = Plan::create([
            'name' => 'Starter Plan',
            'slug' => 'starter',
            'price' => 2499,
            'price_yearly' => 23990,
            'billing_cycle' => 'monthly',
            'max_users' => 5,
            'max_contacts' => 2500,
            'max_messages' => 10000,
        ]);

        $this->growthPlan = Plan::create([
            'name' => 'Professional Growth',
            'slug' => 'growth',
            'price' => 5999,
            'price_yearly' => 57590,
            'billing_cycle' => 'monthly',
            'max_users' => 15,
            'max_contacts' => 10000,
            'max_messages' => 50000,
        ]);

        $this->tenant = Tenant::create([
            'name' => 'Test Tenant',
            'slug' => 'test-tenant',
            'industry' => 'Tech',
            'status' => 'active',
        ]);

        Subscription::create([
            'tenant_id' => $this->tenant->id,
            'plan_id' => $this->starterPlan->id,
            'status' => 'active',
            'billing_cycle' => 'monthly',
            'starts_at' => now(),
            'ends_at' => now()->addMonth(),
        ]);

        $this->admin = User::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Admin User',
            'email' => 'admin@test.com',
            'password' => Hash::make('password123'),
            'role' => 'tenant_admin',
            'status' => 'active',
            'permissions' => ['view_all_chats', 'manage_settings'],
        ]);

        $this->agent = User::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Agent User',
            'email' => 'agent@test.com',
            'password' => Hash::make('password123'),
            'role' => 'agent',
            'status' => 'active',
            'permissions' => [], // No view_all_chats permission
        ]);
    }

    public function test_agent_chat_isolation_and_tag_sharing(): void
    {
        $contact = Contact::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'VIP Customer',
            'phone' => '+919999988888',
            'status' => 'lead',
        ]);

        // Create an unassigned conversation
        $conversation = Conversation::create([
            'tenant_id' => $this->tenant->id,
            'contact_id' => $contact->id,
            'assigned_user_id' => null, // UNASSIGNED!
            'status' => 'open',
            'unread_count' => 0,
            'last_message_at' => now(),
        ]);

        // 1. Agent without view_all_chats cannot see this unassigned conversation in index
        $res = $this->actingAs($this->agent)->getJson('/api/conversations');
        $res->assertStatus(200);
        $this->assertCount(0, $res->json('data'));

        // 2. Agent direct access returns 403 Forbidden
        $res = $this->actingAs($this->agent)->getJson("/api/conversations/{$conversation->id}");
        $res->assertStatus(403);

        // 3. Admin tags / shares agent on this conversation
        $shareRes = $this->actingAs($this->admin)->postJson("/api/conversations/{$conversation->id}/share", [
            'user_ids' => [$this->agent->id],
        ]);
        $shareRes->assertStatus(200);

        // 4. Now Agent CAN see this conversation in index
        $res = $this->actingAs($this->agent)->getJson('/api/conversations');
        $res->assertStatus(200);
        $this->assertCount(1, $res->json('data'));
        $this->assertEquals($conversation->id, $res->json('data.0.id'));

        // 5. Agent can view conversation details
        $res = $this->actingAs($this->agent)->getJson("/api/conversations/{$conversation->id}");
        $res->assertStatus(200);
        $this->assertEquals('VIP Customer', $res->json('customer_360.name'));

        // 6. Admin unshares agent
        $unshareRes = $this->actingAs($this->admin)->deleteJson("/api/conversations/{$conversation->id}/share/{$this->agent->id}");
        $unshareRes->assertStatus(200);

        // 7. Agent is isolated again
        $res = $this->actingAs($this->agent)->getJson('/api/conversations');
        $this->assertCount(0, $res->json('data'));
    }

    public function test_tenant_settings_and_branding(): void
    {
        $payload = [
            'name' => 'Acme Global Corp',
            'industry' => 'Logistics',
            'logo_url' => 'https://example.com/logo.png',
            'currency' => 'USD',
            'timezone' => 'America/New_York',
            'support_email' => 'help@acme.com',
            'support_phone' => '+1 555 123 4567',
        ];

        $res = $this->actingAs($this->admin)->putJson('/api/tenant/settings', $payload);
        $res->assertStatus(200);
        $this->assertEquals('Acme Global Corp', $res->json('tenant.name'));
        $this->assertEquals('https://example.com/logo.png', $res->json('tenant.settings.logo_url'));
        $this->assertEquals('USD', $res->json('tenant.settings.currency'));
    }

    public function test_subscription_monthly_and_yearly_switching(): void
    {
        $res = $this->actingAs($this->admin)->postJson('/api/subscription/switch', [
            'plan_id' => $this->growthPlan->id,
            'billing_cycle' => 'yearly',
        ]);

        $res->assertStatus(200);
        $this->assertEquals('yearly', $res->json('subscription.billing_cycle'));
        $this->assertEquals($this->growthPlan->id, $res->json('subscription.plan_id'));
    }
}
