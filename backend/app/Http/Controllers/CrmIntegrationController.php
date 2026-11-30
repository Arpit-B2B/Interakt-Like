<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\Deal;
use App\Models\Pipeline;
use App\Models\Tenant;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class CrmIntegrationController extends Controller
{
    /**
     * Get current external CRM integration settings and sync status.
     */
    public function getConfig(Request $request): JsonResponse
    {
        $tenant = Tenant::findOrFail($request->user()->tenant_id);
        $settings = $tenant->settings['crm_integration'] ?? [];

        $defaultConfig = [
            'enabled' => false,
            'crm_name' => 'DealSync / Custom CRM',
            'api_url' => 'http://192.168.10.113:3000/api/leads',
            'api_key' => 'ds_live_c430febf4e7b16705f5ee27055f7530cb8f10830e7f36030',
            'tenant_id' => 'tenant-acme-corp',
            'auto_sync' => false,
            'last_sync_at' => null,
            'last_sync_status' => null,
            'synced_contacts_count' => 0,
        ];

        return response()->json(array_merge($defaultConfig, $settings));
    }

    /**
     * Update external CRM integration credentials and endpoint port.
     */
    public function updateConfig(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user->role !== 'tenant_admin' && !$user->hasPermission('manage_settings')) {
            return response()->json(['message' => 'Unauthorized. Admin permission required.'], 403);
        }

        $validated = $request->validate([
            'enabled' => 'required|boolean',
            'crm_name' => 'nullable|string|max:100',
            'api_url' => 'required|string|max:2048',
            'api_key' => 'required|string|max:1024',
            'tenant_id' => 'required|string|max:255',
            'auto_sync' => 'nullable|boolean',
        ]);

        $tenant = Tenant::findOrFail($user->tenant_id);
        $currentSettings = $tenant->settings ?? [];
        $crmSettings = array_merge($currentSettings['crm_integration'] ?? [], [
            'enabled' => $validated['enabled'],
            'crm_name' => $validated['crm_name'] ?? 'DealSync / Custom CRM',
            'api_url' => $validated['api_url'],
            'api_key' => $validated['api_key'],
            'tenant_id' => $validated['tenant_id'],
            'auto_sync' => $validated['auto_sync'] ?? false,
        ]);

        $currentSettings['crm_integration'] = $crmSettings;
        $tenant->settings = $currentSettings;
        $tenant->save();

        return response()->json([
            'message' => 'CRM integration credentials saved successfully',
            'data' => $crmSettings,
        ]);
    }

    /**
     * Test connection to the external CRM REST API using configured bearer token and x-tenant-id.
     */
    public function testConnection(Request $request): JsonResponse
    {
        $tenant = Tenant::findOrFail($request->user()->tenant_id);
        $config = $tenant->settings['crm_integration'] ?? [];

        $apiUrl = $request->input('api_url', $config['api_url'] ?? 'http://192.168.10.113:3000/api/leads');
        $apiKey = $request->input('api_key', $config['api_key'] ?? '');
        $externalTenant = $request->input('tenant_id', $config['tenant_id'] ?? 'tenant-acme-corp');

        if (empty($apiUrl) || empty($apiKey)) {
            return response()->json([
                'success' => false,
                'message' => 'Both API URL endpoint and Authorization API Key are required.',
            ], 422);
        }

        try {
            $response = Http::withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'x-tenant-id' => $externalTenant,
                'Content-Type' => 'application/json',
            ])->timeout(6)->get($apiUrl);

            if ($response->successful()) {
                $data = $response->json();
                $count = is_array($data) ? count($data) : (isset($data['data']) && is_array($data['data']) ? count($data['data']) : 1);

                return response()->json([
                    'success' => true,
                    'status_code' => $response->status(),
                    'message' => "Connection successful! External CRM returned {$count} lead record(s).",
                    'preview' => is_array($data) ? array_slice($data, 0, 2) : $data,
                ]);
            }

            return response()->json([
                'success' => false,
                'status_code' => $response->status(),
                'message' => "External CRM responded with HTTP {$response->status()}: " . substr($response->body(), 0, 300),
            ]);
        } catch (\Exception $e) {
            // Informative offline diagnostic for local IP or unreachable development server
            return response()->json([
                'success' => false,
                'status_code' => 0,
                'message' => "Connection to external endpoint ({$apiUrl}) could not be established: " . $e->getMessage() . ". Ensure the target CRM server is running and accessible.",
                'diagnostic' => [
                    'target_url' => $apiUrl,
                    'x_tenant_id' => $externalTenant,
                    'auth_header_format' => 'Bearer ' . substr($apiKey, 0, 10) . '...',
                ],
            ]);
        }
    }

    /**
     * Synchronize leads from external CRM into this platform.
     */
    public function sync(Request $request): JsonResponse
    {
        $tenant = Tenant::findOrFail($request->user()->tenant_id);
        $config = $tenant->settings['crm_integration'] ?? [];

        $apiUrl = $config['api_url'] ?? 'http://192.168.10.113:3000/api/leads';
        $apiKey = $config['api_key'] ?? '';
        $externalTenant = $config['tenant_id'] ?? 'tenant-acme-corp';

        $syncedCount = 0;
        $errors = [];

        try {
            $response = Http::withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'x-tenant-id' => $externalTenant,
                'Content-Type' => 'application/json',
            ])->timeout(10)->get($apiUrl);

            if ($response->successful()) {
                $payload = $response->json();
                $leads = is_array($payload) ? $payload : ($payload['data'] ?? ($payload['leads'] ?? []));

                foreach ($leads as $lead) {
                    if (empty($lead['name']) && empty($lead['phone'])) {
                        continue;
                    }

                    $phone = $lead['phone'] ?? ('+9199' . rand(10000000, 99999999));
                    Contact::updateOrCreate(
                        [
                            'tenant_id' => $tenant->id,
                            'phone' => $phone,
                        ],
                        [
                            'name' => $lead['name'] ?? 'CRM Lead',
                            'email' => $lead['email'] ?? null,
                            'company' => $lead['company'] ?? ($lead['organization'] ?? null),
                            'location' => $lead['location'] ?? ($lead['city'] ?? null),
                            'status' => $lead['status'] ?? 'lead',
                            'lead_score' => $lead['lead_score'] ?? ($lead['score'] ?? 50),
                            'lead_category' => $lead['lead_category'] ?? 'warm',
                            'source' => 'External CRM (DealSync)',
                            'last_interaction_at' => Carbon::now(),
                        ]
                    );
                    $syncedCount++;
                }
            } else {
                $errors[] = "CRM returned HTTP {$response->status()}";
            }
        } catch (\Exception $e) {
            $errors[] = $e->getMessage();
        }

        // Update sync record in tenant settings
        $currentSettings = $tenant->settings ?? [];
        $currentSettings['crm_integration'] = array_merge($currentSettings['crm_integration'] ?? [], [
            'last_sync_at' => Carbon::now()->toIso8601String(),
            'last_sync_status' => empty($errors) ? 'success' : 'error',
            'synced_contacts_count' => ($currentSettings['crm_integration']['synced_contacts_count'] ?? 0) + $syncedCount,
        ]);
        $tenant->settings = $currentSettings;
        $tenant->save();

        return response()->json([
            'message' => $syncedCount > 0
                ? "Synchronized {$syncedCount} lead(s) from external CRM successfully."
                : (empty($errors) ? "No new leads found to synchronize." : "CRM Sync failed: " . implode(', ', $errors)),
            'synced_count' => $syncedCount,
            'errors' => $errors,
            'last_sync_at' => Carbon::now()->toIso8601String(),
        ]);
    }
}
