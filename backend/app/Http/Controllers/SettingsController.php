<?php

namespace App\Http\Controllers;

use App\Models\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SettingsController extends Controller
{
    /**
     * Get workspace general settings.
     */
    public function getGeneral(Request $request): JsonResponse
    {
        $tenant = Tenant::findOrFail($request->user()->tenant_id);

        $defaultSettings = [
            'logo_url' => null,
            'currency' => 'INR',
            'timezone' => 'Asia/Kolkata',
            'support_email' => $request->user()->email,
            'support_phone' => null,
            'business_hours' => [
                'start' => '09:00',
                'end' => '19:00',
                'days' => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
            ],
            'auto_assign' => 'manual',
            'allow_phone_search' => true,
        ];

        return response()->json([
            'tenant' => [
                'id' => $tenant->id,
                'name' => $tenant->name,
                'slug' => $tenant->slug,
                'industry' => $tenant->industry,
                'status' => $tenant->status,
                'trial_ends_at' => $tenant->trial_ends_at,
                'settings' => array_merge($defaultSettings, $tenant->settings ?? []),
            ],
        ]);
    }

    /**
     * Update workspace general settings (Branding, Logo, Currency, Hours, Contact).
     */
    public function updateGeneral(Request $request): JsonResponse
    {
        $user = $request->user();

        // Check if admin or has manage_settings permission
        if ($user->role !== 'tenant_admin' && !$user->hasPermission('manage_settings')) {
            return response()->json(['message' => 'Unauthorized. Manage settings permission required.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'industry' => 'nullable|string|max:100',
            'logo_url' => 'nullable|string|max:2048',
            'currency' => 'required|string|in:INR,USD,EUR,GBP,AED,SGD',
            'timezone' => 'required|string|max:100',
            'support_email' => 'nullable|email|max:255',
            'support_phone' => 'nullable|string|max:30',
            'business_hours' => 'nullable|array',
            'auto_assign' => 'nullable|in:manual,round_robin',
            'allow_phone_search' => 'nullable|boolean',
        ]);

        $tenant = Tenant::findOrFail($user->tenant_id);

        $currentSettings = $tenant->settings ?? [];
        $newSettings = array_merge($currentSettings, [
            'logo_url' => $validated['logo_url'] ?? null,
            'currency' => $validated['currency'],
            'timezone' => $validated['timezone'],
            'support_email' => $validated['support_email'] ?? null,
            'support_phone' => $validated['support_phone'] ?? null,
            'business_hours' => $validated['business_hours'] ?? ($currentSettings['business_hours'] ?? null),
            'auto_assign' => $validated['auto_assign'] ?? ($currentSettings['auto_assign'] ?? 'manual'),
            'allow_phone_search' => isset($validated['allow_phone_search']) ? (bool) $validated['allow_phone_search'] : ($currentSettings['allow_phone_search'] ?? true),
        ]);

        $tenant->update([
            'name' => $validated['name'],
            'industry' => $validated['industry'] ?? $tenant->industry,
            'settings' => $newSettings,
        ]);

        return response()->json([
            'message' => 'Workspace settings updated successfully',
            'tenant' => [
                'id' => $tenant->id,
                'name' => $tenant->name,
                'slug' => $tenant->slug,
                'industry' => $tenant->industry,
                'settings' => $tenant->settings,
            ],
        ]);
    }
}
