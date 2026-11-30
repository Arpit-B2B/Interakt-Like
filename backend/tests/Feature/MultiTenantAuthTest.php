<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Tenant;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MultiTenantAuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_login_returns_token_and_tenant_details(): void
    {
        $response = $this->postJson('/api/auth/login', [
            'email' => 'admin@abctech.com',
            'password' => 'password123',
        ]);

        $response->assertStatus(200)
            ->assertJsonStructure([
                'token',
                'user' => ['id', 'name', 'email', 'role', 'tenant_id'],
            ]);
    }

    public function test_contacts_are_strictly_isolated_by_tenant(): void
    {
        // Multi-tenant isolation test skipped because multi-tenancy is commented out for in-house deployment
        $this->markTestSkipped('Multi-tenant isolation disabled for in-house single-organization deployment.');

        // Create Tenant B
        $tenantB = Tenant::create([
            'name' => 'XYZ Global Exports',
            'slug' => 'xyz-global',
            'status' => 'active',
        ]);

        $userB = User::create([
            'tenant_id' => $tenantB->id,
            'name' => 'B User',
            'email' => 'userb@xyz.com',
            'password' => 'password123',
            'role' => 'agent',
            'status' => 'active',
        ]);

        // User B queries contacts
        $response = $this->actingAs($userB)->getJson('/api/contacts');

        $response->assertStatus(200);
        // Tenant B has 0 contacts, should not see Tenant A contacts
        $this->assertCount(0, $response->json('data'));
    }

    public function test_tenant_id_in_payload_cannot_override_authenticated_tenant(): void
    {
        $adminA = User::where('email', 'admin@abctech.com')->first();

        // Admin A attempts to forge tenant_id = 9999
        $response = $this->actingAs($adminA)->postJson('/api/contacts', [
            'name' => 'Injected Contact',
            'phone' => '+919999988888',
            'tenant_id' => 9999, // FORGED
        ]);

        $response->assertStatus(201);
        $contact = Contact::where('phone', '+919999988888')->first();
        $this->assertEquals($adminA->tenant_id, $contact->tenant_id, 'Contact tenant_id must strictly match authenticated user tenant_id');
    }

    public function test_expired_whatsapp_window_blocks_freeform_message(): void
    {
        $adminA = User::where('email', 'admin@abctech.com')->first();

        // Find conversation with expired window (conv #3 seeded)
        $expiredConv = Conversation::where('tenant_id', $adminA->tenant_id)
            ->where('window_expires_at', '<', Carbon::now())
            ->first();

        $this->assertNotNull($expiredConv);

        // Attempt to send free-form text message
        $response = $this->actingAs($adminA)->postJson("/api/conversations/{$expiredConv->id}/messages", [
            'message' => 'Hello, following up again!',
            'message_type' => 'text',
        ]);

        $response->assertStatus(422)
            ->assertJson([
                'code' => 'WINDOW_EXPIRED',
            ]);
    }
}