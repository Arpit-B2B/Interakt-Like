<?php

namespace App\Http\Controllers;

use App\Models\Team;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TeamController extends Controller
{
    /**
     * System defined permission matrix.
     */
    public const SYSTEM_PERMISSIONS = [
        [
            'key' => 'view_all_chats',
            'name' => 'View All Inbound Chats',
            'category' => 'Inbox & Messaging',
            'description' => 'Allows agent to see all workspace conversations, even when not directly assigned or tagged.',
        ],
        [
            'key' => 'manage_contacts',
            'name' => 'Create & Edit Contacts',
            'category' => 'CRM Contacts',
            'description' => 'Can add new contacts, edit customer phone/email, and manage tags.',
        ],
        [
            'key' => 'delete_contacts',
            'name' => 'Delete Contacts',
            'category' => 'CRM Contacts',
            'description' => 'Can permanently delete customer contact records from workspace.',
        ],
        [
            'key' => 'manage_deals',
            'name' => 'Manage Sales Deals & Pipelines',
            'category' => 'Sales Pipeline',
            'description' => 'Can create deals, move stages on the Kanban board, and close deals.',
        ],
        [
            'key' => 'manage_team',
            'name' => 'Manage Team Members & Teams',
            'category' => 'Team & Roles',
            'description' => 'Can invite new agents, create departments/teams, and assign team leaders.',
        ],
        [
            'key' => 'manage_settings',
            'name' => 'Workspace & WhatsApp Settings',
            'category' => 'Administration',
            'description' => 'Can update branding, business hours, and Meta WhatsApp Cloud API credentials.',
        ],
        [
            'key' => 'send_templates',
            'name' => 'Send WhatsApp Broadcast Templates',
            'category' => 'Inbox & Campaigns',
            'description' => 'Can send approved Meta templates to re-open closed 24h conversation windows.',
        ],
        [
            'key' => 'view_reports',
            'name' => 'View Revenue & Performance Reports',
            'category' => 'Analytics',
            'description' => 'Access to Revenue-at-Risk calculations, agent response analytics, and conversion KPIs.',
        ],
    ];

    /**
     * List team members in the tenant with their assigned team.
     */
    public function index(Request $request): JsonResponse
    {
        $users = User::where('tenant_id', $request->user()->tenant_id)
            ->with(['team:id,name,leader_id', 'ledTeams:id,name,leader_id'])
            ->select('id', 'tenant_id', 'team_id', 'name', 'email', 'role', 'status', 'phone', 'avatar', 'permissions', 'created_at')
            ->get();

        $teams = Team::where('tenant_id', $request->user()->tenant_id)
            ->with(['leader:id,name,email,avatar', 'members:id,team_id,name,email,role,avatar'])
            ->withCount('members')
            ->get();

        return response()->json([
            'users' => $users,
            'teams' => $teams,
            'available_permissions' => self::SYSTEM_PERMISSIONS,
        ]);
    }

    /**
     * Dynamic user creation:
     * When admin creates user, backend automatically assigns user.tenant_id.
     */
    public function store(Request $request): JsonResponse
    {
        if ($request->user()->role === 'agent') {
            return response()->json(['message' => 'Unauthorized: Agents cannot add team members.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8',
            'role' => 'required|in:tenant_admin,manager,agent',
            'phone' => 'nullable|string|max:30',
            'team_id' => 'nullable|exists:teams,id',
            'permissions' => 'nullable|array',
            'permissions.*' => 'string',
        ]);

        $defaultPermissions = match ($validated['role']) {
            'tenant_admin' => array_column(self::SYSTEM_PERMISSIONS, 'key'),
            'manager' => ['view_all_chats', 'manage_contacts', 'manage_deals', 'manage_team', 'send_templates', 'view_reports'],
            'agent' => ['manage_contacts', 'manage_deals'],
            default => [],
        };

        $user = User::create([
            'tenant_id' => $request->user()->tenant_id,
            'team_id' => $validated['team_id'] ?? null,
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => $validated['password'],
            'role' => $validated['role'],
            'status' => 'active',
            'phone' => $validated['phone'] ?? null,
            'permissions' => $validated['permissions'] ?? $defaultPermissions,
        ]);

        return response()->json([
            'message' => 'Team member added successfully',
            'data' => $user->load('team:id,name'),
        ], 201);
    }

    /**
     * Update user role, team, or status.
     */
    public function update(Request $request, User $user): JsonResponse
    {
        if ($user->tenant_id !== $request->user()->tenant_id) {
            return response()->json(['message' => 'Unauthorized action.'], 403);
        }

        $validated = $request->validate([
            'role' => 'sometimes|in:tenant_admin,manager,agent',
            'status' => 'sometimes|in:active,inactive',
            'phone' => 'nullable|string|max:30',
            'team_id' => 'nullable|exists:teams,id',
            'permissions' => 'nullable|array',
            'permissions.*' => 'string',
        ]);

        $user->update($validated);

        return response()->json([
            'message' => 'Team member updated',
            'data' => $user->load(['team:id,name', 'ledTeams:id,name']),
        ]);
    }

    /**
     * Update specific user permissions.
     */
    public function updatePermissions(Request $request, User $user): JsonResponse
    {
        if ($request->user()->role !== 'tenant_admin') {
            return response()->json(['message' => 'Unauthorized: Only Tenant Admins can modify permissions.'], 403);
        }

        if ($user->tenant_id !== $request->user()->tenant_id) {
            return response()->json(['message' => 'Unauthorized action.'], 403);
        }

        $validated = $request->validate([
            'permissions' => 'required|array',
            'permissions.*' => 'string',
        ]);

        $user->update([
            'permissions' => $validated['permissions'],
        ]);

        return response()->json([
            'message' => 'Permissions updated successfully',
            'data' => $user,
        ]);
    }

    /**
     * Get all teams for tenant with leader and members.
     */
    public function listTeams(Request $request): JsonResponse
    {
        $teams = Team::where('tenant_id', $request->user()->tenant_id)
            ->with(['leader:id,name,email,avatar,role', 'members:id,team_id,name,email,role,avatar,phone'])
            ->withCount('members')
            ->get();

        return response()->json($teams);
    }

    /**
     * Create a new team/department with designated team leader.
     */
    public function storeTeam(Request $request): JsonResponse
    {
        if ($request->user()->role === 'agent') {
            return response()->json(['message' => 'Unauthorized: Only Admins and Managers can create teams.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string|max:1000',
            'leader_id' => 'nullable|exists:users,id',
            'member_ids' => 'nullable|array',
            'member_ids.*' => 'exists:users,id',
        ]);

        $team = Team::create([
            'tenant_id' => $request->user()->tenant_id,
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'leader_id' => $validated['leader_id'] ?? null,
        ]);

        // Assign members to this team if provided
        if (!empty($validated['member_ids'])) {
            User::where('tenant_id', $request->user()->tenant_id)
                ->whereIn('id', $validated['member_ids'])
                ->update(['team_id' => $team->id]);
        }

        // If leader is assigned, ensure leader is also in tenant and mapped to team
        if (!empty($validated['leader_id'])) {
            User::where('tenant_id', $request->user()->tenant_id)
                ->where('id', $validated['leader_id'])
                ->update(['team_id' => $team->id]);
        }

        return response()->json([
            'message' => 'Team created successfully',
            'data' => $team->load(['leader:id,name,email,avatar', 'members:id,team_id,name,email,role,avatar']),
        ], 201);
    }

    /**
     * Update an existing team and team leader.
     */
    public function updateTeam(Request $request, Team $team): JsonResponse
    {
        if ($team->tenant_id !== $request->user()->tenant_id) {
            return response()->json(['message' => 'Unauthorized team access.'], 403);
        }

        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'description' => 'nullable|string|max:1000',
            'leader_id' => 'nullable|exists:users,id',
            'member_ids' => 'nullable|array',
            'member_ids.*' => 'exists:users,id',
        ]);

        $team->update([
            'name' => $validated['name'] ?? $team->name,
            'description' => array_key_exists('description', $validated) ? $validated['description'] : $team->description,
            'leader_id' => array_key_exists('leader_id', $validated) ? $validated['leader_id'] : $team->leader_id,
        ]);

        if (isset($validated['member_ids'])) {
            // Unassign members previously in this team who are no longer listed
            User::where('tenant_id', $request->user()->tenant_id)
                ->where('team_id', $team->id)
                ->whereNotIn('id', $validated['member_ids'])
                ->update(['team_id' => null]);

            // Assign new members
            User::where('tenant_id', $request->user()->tenant_id)
                ->whereIn('id', $validated['member_ids'])
                ->update(['team_id' => $team->id]);
        }

        return response()->json([
            'message' => 'Team updated successfully',
            'data' => $team->load(['leader:id,name,email,avatar', 'members:id,team_id,name,email,role,avatar']),
        ]);
    }

    /**
     * Delete team and release member associations.
     */
    public function destroyTeam(Request $request, Team $team): JsonResponse
    {
        if ($team->tenant_id !== $request->user()->tenant_id) {
            return response()->json(['message' => 'Unauthorized team access.'], 403);
        }

        User::where('tenant_id', $request->user()->tenant_id)
            ->where('team_id', $team->id)
            ->update(['team_id' => null]);

        $team->delete();

        return response()->json(['message' => 'Team deleted successfully']);
    }

    /**
     * Assign member to team.
     */
    public function assignTeamMember(Request $request, Team $team): JsonResponse
    {
        if ($team->tenant_id !== $request->user()->tenant_id) {
            return response()->json(['message' => 'Unauthorized action.'], 403);
        }

        $validated = $request->validate([
            'user_id' => 'required|exists:users,id',
        ]);

        $user = User::where('tenant_id', $request->user()->tenant_id)->findOrFail($validated['user_id']);
        $user->update(['team_id' => $team->id]);

        return response()->json([
            'message' => "User {$user->name} assigned to {$team->name}",
            'data' => $team->load(['leader:id,name,email,avatar', 'members:id,team_id,name,email,role,avatar']),
        ]);
    }

    /**
     * Remove member from team.
     */
    public function removeTeamMember(Request $request, Team $team, User $user): JsonResponse
    {
        if ($team->tenant_id !== $request->user()->tenant_id || $user->tenant_id !== $request->user()->tenant_id) {
            return response()->json(['message' => 'Unauthorized action.'], 403);
        }

        if ($user->team_id === $team->id) {
            $user->update(['team_id' => null]);
        }

        if ($team->leader_id === $user->id) {
            $team->update(['leader_id' => null]);
        }

        return response()->json([
            'message' => "User {$user->name} removed from {$team->name}",
            'data' => $team->load(['leader:id,name,email,avatar', 'members:id,team_id,name,email,role,avatar']),
        ]);
    }

    /**
     * Get system permissions list.
     */
    public function permissions(): JsonResponse
    {
        return response()->json(self::SYSTEM_PERMISSIONS);
    }
}
