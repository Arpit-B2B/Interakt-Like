<?php

namespace App\Http\Controllers;

use App\Models\Message;
use App\Models\Plan;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SuperAdminController extends Controller
{
    /**
     * System overview metrics for platform owner.
     */
    public function systemStats(): JsonResponse
    {
        return response()->json([
            'total_tenants' => Tenant::count(),
            'active_tenants' => Tenant::where('status', 'active')->count(),
            'trial_tenants' => Tenant::where('status', 'trial')->count(),
            'suspended_tenants' => Tenant::where('status', 'suspended')->count(),
            'total_users' => User::count(),
            'total_messages_processed' => Message::count(),
        ]);
    }

    /**
     * List all customer tenants with plan details.
     */
    public function tenants(): JsonResponse
    {
        $tenants = Tenant::with(['subscription.plan'])
            ->withCount(['users', 'contacts', 'conversations'])
            ->orderBy('created_at', 'desc')
            ->paginate(25);

        return response()->json($tenants);
    }

    /**
     * Activate or suspend a tenant workspace.
     */
    public function updateTenantStatus(Request $request, Tenant $tenant): JsonResponse
    {
        $validated = $request->validate([
            'status' => 'required|in:active,suspended,trial',
        ]);

        $tenant->update(['status' => $validated['status']]);

        return response()->json([
            'message' => "Tenant status updated to {$validated['status']}",
            'data' => $tenant,
        ]);
    }

    /**
     * List subscription plans.
     */
    public function plans(): JsonResponse
    {
        return response()->json(Plan::all());
    }
}
