<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TeamController extends Controller
{
    /**
     * List team members in the tenant.
     */
    public function index(Request $request): JsonResponse
    {
        $users = User::where('tenant_id', $request->user()->tenant_id)
            ->select('id', 'tenant_id', 'name', 'email', 'role', 'status', 'phone', 'created_at')
            ->get();

        return response()->json($users);
    }

    /**
     * Dynamic user creation:
     * When ABC Technologies (tenant_id = 15) admin creates user,
     * backend automatically assigns user.tenant_id = 15.
     * The admin NEVER sends or chooses tenant_id.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8',
            'role' => 'required|in:tenant_admin,manager,agent',
            'phone' => 'nullable|string|max:30',
        ]);

        $user = User::create([
            'tenant_id' => $request->user()->tenant_id,
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => $validated['password'],
            'role' => $validated['role'],
            'status' => 'active',
            'phone' => $validated['phone'] ?? null,
        ]);

        return response()->json([
            'message' => 'Team member added successfully',
            'data' => $user,
        ], 201);
    }

    /**
     * Update user role or status.
     */
    public function update(Request $request, User $user): JsonResponse
    {
        // Enforce that user belongs to same tenant
        if ($user->tenant_id !== $request->user()->tenant_id) {
            return response()->json(['message' => 'Unauthorized action.'], 403);
        }

        $validated = $request->validate([
            'role' => 'sometimes|in:tenant_admin,manager,agent',
            'status' => 'sometimes|in:active,inactive',
            'phone' => 'nullable|string|max:30',
        ]);

        $user->update($validated);

        return response()->json(['message' => 'Team member updated', 'data' => $user]);
    }
}
