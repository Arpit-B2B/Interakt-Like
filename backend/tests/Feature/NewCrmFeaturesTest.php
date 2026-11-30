<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Team;
use App\Models\Template;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class NewCrmFeaturesTest extends TestCase
{
    use RefreshDatabase;

    protected Tenant $tenant;
    protected User $admin;
    protected User $teamLeader;
    protected User $agent1;
    protected User $agent2;
    protected Team $salesTeam;

    protected function setUp(): void
    {
        parent::setUp();

        $plan = Plan::firstOrCreate(
            ['slug' => 'premium'],
            [
                'name' => 'Premium Plan',
                'price' => 7999,
                'price_yearly' => 76990,
                'billing_cycle' => 'yearly',
                'max_users' => 50,
                'max_contacts' => 50000,
                'max_messages' => 250000,
            ]
        );

        $this->tenant = Tenant::create([
            'name' => 'Acme Corporation',
            'slug' => 'acme-corp',
            'industry' => 'Sales & Tech',
            'status' => 'active',
            'settings' => [
                'allow_phone_search' => true,
            ],
        ]);

        Subscription::create([
            'tenant_id' => $this->tenant->id,
            'plan_id' => $plan->id,
            'status' => 'active',
            'billing_cycle' => 'yearly',
            'starts_at' => now(),
            'ends_at' => now()->addYear(),
        ]);

        $this->admin = User::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Admin Boss',
            'email' => 'admin@acme.com',
            'password' => Hash::make('password123'),
            'role' => 'tenant_admin',
            'status' => 'active',
            'permissions' => ['view_all_chats', 'manage_team', 'manage_settings'],
        ]);

        $this->teamLeader = User::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Sales Leader',
            'email' => 'leader@acme.com',
            'password' => Hash::make('password123'),
            'role' => 'manager',
            'status' => 'active',
            'permissions' => ['manage_contacts', 'manage_deals'],
        ]);

        $this->salesTeam = Team::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Inbound Sales',
            'description' => 'Handles incoming WhatsApp inquiries',
            'leader_id' => $this->teamLeader->id,
        ]);

        $this->teamLeader->update(['team_id' => $this->salesTeam->id]);

        $this->agent1 = User::create([
            'tenant_id' => $this->tenant->id,
            'team_id' => $this->salesTeam->id,
            'name' => 'Agent One',
            'email' => 'agent1@acme.com',
            'password' => Hash::make('password123'),
            'role' => 'agent',
            'status' => 'active',
            'permissions' => [],
        ]);

        $this->agent2 = User::create([
            'tenant_id' => $this->tenant->id,
            'team_id' => null, // Independent agent
            'name' => 'Agent Two',
            'email' => 'agent2@acme.com',
            'password' => Hash::make('password123'),
            'role' => 'agent',
            'status' => 'active',
            'permissions' => [],
        ]);
    }

    public function test_team_creation_and_member_mapping(): void
    {
        $response = $this->actingAs($this->admin)->postJson('/api/teams', [
            'name' => 'Support Desk',
            'description' => 'Customer technical support',
            'leader_id' => $this->teamLeader->id,
            'member_ids' => [$this->agent2->id],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Support Desk');

        $this->assertDatabaseHas('teams', ['name' => 'Support Desk', 'tenant_id' => $this->tenant->id]);
        $this->assertEquals($response->json('data.id'), $this->agent2->fresh()->team_id);
    }

    public function test_team_leader_can_see_subordinate_chats_down_the_line(): void
    {
        $contact = Contact::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Subordinate Client',
            'phone' => '+919876540001',
            'status' => 'lead',
        ]);

        // Conversation assigned to Agent 1 (who belongs to Inbound Sales, led by $this->teamLeader)
        $subordinateConv = Conversation::create([
            'tenant_id' => $this->tenant->id,
            'contact_id' => $contact->id,
            'assigned_user_id' => $this->agent1->id,
            'status' => 'open',
            'window_expires_at' => now()->addHours(20),
        ]);

        // 1. Team leader accessing subordinate conversation -> SUCCESS (200)
        $leaderRes = $this->actingAs($this->teamLeader)->getJson("/api/conversations/{$subordinateConv->id}");
        $leaderRes->assertStatus(200);

        // 2. Unrelated agent2 accessing Agent 1's conversation -> FORBIDDEN (403)
        $agent2Res = $this->actingAs($this->agent2)->getJson("/api/conversations/{$subordinateConv->id}");
        $agent2Res->assertStatus(403);
    }

    public function test_unassigned_queue_is_restricted_from_normal_agents(): void
    {
        $contact = Contact::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Unassigned Lead',
            'phone' => '+919876540002',
            'status' => 'lead',
        ]);

        $unassignedConv = Conversation::create([
            'tenant_id' => $this->tenant->id,
            'contact_id' => $contact->id,
            'assigned_user_id' => null, // UNASSIGNED!
            'status' => 'open',
            'window_expires_at' => now()->addHours(20),
        ]);

        // Admin can access unassigned queue
        $adminRes = $this->actingAs($this->admin)->getJson('/api/conversations?unassigned=1');
        $adminRes->assertStatus(200);

        // Team Leader / Manager can access unassigned queue
        $leaderRes = $this->actingAs($this->teamLeader)->getJson('/api/conversations?unassigned=1');
        $leaderRes->assertStatus(200);

        // Regular Agent is blocked from unassigned queue
        $agentRes = $this->actingAs($this->agent2)->getJson('/api/conversations?unassigned=1');
        $agentRes->assertStatus(403);
    }

    public function test_conversation_can_be_assigned_to_agent_or_line_manager(): void
    {
        $contact = Contact::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Routing Lead',
            'phone' => '+919876540003',
            'status' => 'lead',
        ]);

        $conv = Conversation::create([
            'tenant_id' => $this->tenant->id,
            'contact_id' => $contact->id,
            'assigned_user_id' => null,
            'status' => 'open',
        ]);

        // Admin assigns conversation to Line Manager
        $assignRes = $this->actingAs($this->admin)->postJson("/api/conversations/{$conv->id}/assign", [
            'assigned_user_id' => $this->teamLeader->id,
        ]);

        $assignRes->assertStatus(200);
        $this->assertEquals($this->teamLeader->id, $conv->fresh()->assigned_user_id);

        // Reassign to Agent 1
        $reassignRes = $this->actingAs($this->teamLeader)->postJson("/api/conversations/{$conv->id}/assign", [
            'assigned_user_id' => $this->agent1->id,
        ]);

        $reassignRes->assertStatus(200);
        $this->assertEquals($this->agent1->id, $conv->fresh()->assigned_user_id);
    }

    public function test_contact_phone_search_can_be_disabled(): void
    {
        Contact::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Secret Customer',
            'phone' => '+919988776655',
            'company' => 'Apex Corp',
            'status' => 'customer',
        ]);

        // 1. When allow_phone_search is true -> Agent can search phone
        $resEnabled = $this->actingAs($this->agent2)->getJson('/api/contacts?search=9988776655');
        $this->assertCount(1, $resEnabled->json('data'));

        // 2. Disable phone search in tenant settings
        $settings = $this->tenant->settings;
        $settings['allow_phone_search'] = false;
        $this->tenant->update(['settings' => $settings]);

        // 3. Agent searching by phone now finds 0 results
        $resDisabled = $this->actingAs($this->agent2)->getJson('/api/contacts?search=9988776655');
        $this->assertCount(0, $resDisabled->json('data'));

        // Agent can still search by name or company
        $resName = $this->actingAs($this->agent2)->getJson('/api/contacts?search=Secret');
        $this->assertCount(1, $resName->json('data'));
    }

    public function test_template_creation_and_meta_submission(): void
    {
        $response = $this->actingAs($this->admin)->postJson('/api/templates', [
            'name' => 'order_confirmation_v1',
            'category' => 'utility',
            'language' => 'en',
            'body' => 'Hi {{1}}, your order #{{2}} has been confirmed and dispatched!',
            'footer' => 'Reply STOP to opt out',
            'submit_to_meta' => true,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'order_confirmation_v1')
            ->assertJsonPath('data.status', 'submitted');

        $this->assertDatabaseHas('templates', [
            'tenant_id' => $this->tenant->id,
            'name' => 'order_confirmation_v1',
            'status' => 'submitted',
        ]);
    }

    public function test_crm_integration_configuration_and_test(): void
    {
        $updateRes = $this->actingAs($this->admin)->postJson('/api/integrations/crm', [
            'enabled' => true,
            'api_url' => 'http://192.168.10.113:3000/api/leads',
            'api_key' => 'ds_live_c430febf4e7b16705f5ee27055f7530cb8f10830e7f36030',
            'tenant_id' => 'tenant-acme-corp',
        ]);

        $updateRes->assertStatus(200)
            ->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.tenant_id', 'tenant-acme-corp');

        // Test connection endpoint returns structured response
        $testRes = $this->actingAs($this->admin)->postJson('/api/integrations/crm/test', [
            'api_url' => 'http://192.168.10.113:3000/api/leads',
            'api_key' => 'ds_live_c430febf4e7b16705f5ee27055f7530cb8f10830e7f36030',
            'tenant_id' => 'tenant-acme-corp',
        ]);

        $testRes->assertStatus(200);
        $this->assertArrayHasKey('message', $testRes->json());
    }

    public function test_message_with_file_attachment_upload(): void
    {
        Storage::fake('public');

        $contact = Contact::create([
            'tenant_id' => $this->tenant->id,
            'name' => 'Attachment Client',
            'phone' => '+919876540004',
            'status' => 'lead',
        ]);

        $conv = Conversation::create([
            'tenant_id' => $this->tenant->id,
            'contact_id' => $contact->id,
            'assigned_user_id' => $this->admin->id,
            'status' => 'open',
            'window_expires_at' => now()->addHours(24),
        ]);

        $file = UploadedFile::fake()->create('quotation_revised.pdf', 500, 'application/pdf');

        $response = $this->actingAs($this->admin)->postJson("/api/conversations/{$conv->id}/messages", [
            'message' => 'Please find attached the official price quote.',
            'file' => $file,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.message_type', 'document');

        $this->assertDatabaseHas('message_attachments', [
            'tenant_id' => $this->tenant->id,
            'file_name' => 'quotation_revised.pdf',
        ]);
    }
}
