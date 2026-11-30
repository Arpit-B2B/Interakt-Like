<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\User;
use App\Services\WhatsApp\WhatsAppWindowHelper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ConversationController extends Controller
{
    /**
     * Check if user can view or interact with this conversation.
     * Admins and managers can view all chats.
     * Team leaders can view chats of themselves AND their subordinates down the line.
     * Agents can view only if assigned or shared/tagged, unless they have view_all_chats permission.
     * Unassigned chats are restricted to Admins and Line Managers / Team Leaders.
     */
    protected function userCanAccess(User $user, Conversation $conversation): bool
    {
        if (in_array($user->role, ['tenant_admin', 'manager', 'super_admin'])) {
            return true;
        }

        if ($user->hasPermission('view_all_chats')) {
            return true;
        }

        if ($conversation->assigned_user_id === $user->id) {
            return true;
        }

        if ($conversation->sharedUsers()->where('users.id', $user->id)->exists()) {
            return true;
        }

        // Down-the-line team leader hierarchy check:
        // Team leaders can see chats assigned to any subordinate in the teams they lead
        if ($conversation->assigned_user_id) {
            $subordinateIds = $user->getSubordinateUserIds();
            if (in_array($conversation->assigned_user_id, $subordinateIds)) {
                return true;
            }
        }

        // Unassigned chats: restricted to Admins, Managers, and Team Leaders
        if ($conversation->assigned_user_id === null && ($user->isTeamLeader() || $user->hasPermission('manage_team'))) {
            return true;
        }

        return false;
    }

    /**
     * List conversations with search, filtering, 24h window intelligence, team hierarchy, and agent isolation.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $tenant = \App\Models\Tenant::find($user->tenant_id);
        $allowPhoneSearch = $tenant?->settings['allow_phone_search'] ?? true;

        $query = Conversation::with([
            'contact.tags',
            'assignedUser.team:id,name',
            'sharedUsers:id,name,email,avatar',
            'messages' => function ($q) {
                $q->latest()->limit(1);
            }
        ]);

        // AGENT & TEAM LEADER HIERARCHY ISOLATION:
        // Normal agents without view_all_chats only see assigned or shared chats.
        // Team leaders also see chats assigned to subordinates in teams they lead.
        // Normal agents NEVER see unassigned chats.
        if ($user->role === 'agent' && !$user->hasPermission('view_all_chats')) {
            $subordinateIds = $user->getSubordinateUserIds();
            $visibleUserIds = array_unique(array_merge([$user->id], $subordinateIds));
            $isLeader = !empty($subordinateIds);

            $query->where(function ($q) use ($visibleUserIds, $user, $isLeader) {
                $q->whereIn('assigned_user_id', $visibleUserIds)
                  ->orWhereHas('sharedUsers', function ($sq) use ($user) {
                      $sq->where('users.id', $user->id);
                  });

                // Team leaders can also view unassigned queue if specifically accessing unassigned filter
                if ($isLeader) {
                    $q->orWhereNull('assigned_user_id');
                }
            });
        }

        // Filter by unassigned queue (strictly restricted to admins, managers, and team leaders)
        if ($request->boolean('unassigned')) {
            if ($user->role === 'agent' && !$user->isTeamLeader() && !$user->hasPermission('view_all_chats')) {
                return response()->json([
                    'message' => 'Unauthorized: Unassigned chat queue is restricted to Administrators and Line Managers.'
                ], 403);
            }
            $query->whereNull('assigned_user_id');
        }

        // Filter by status
        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        // Filter by unread
        if ($request->boolean('unread')) {
            $query->where('unread_count', '>', 0);
        }

        // Filter by assigned to me
        if ($request->boolean('assigned_to_me')) {
            $query->where('assigned_user_id', $user->id);
        }

        // Search contact name, phone (if permitted/enabled), or company
        if ($request->filled('search')) {
            $search = $request->query('search');
            $canSearchPhone = ($user->role !== 'agent') || $allowPhoneSearch;

            $query->whereHas('contact', function ($q) use ($search, $canSearchPhone) {
                $q->where(function ($sq) use ($search, $canSearchPhone) {
                    $sq->where('name', 'like', "%{$search}%")
                       ->orWhere('company', 'like', "%{$search}%");
                    if ($canSearchPhone) {
                        $sq->orWhere('phone', 'like', "%{$search}%");
                    }
                });
            });
        }

        $conversations = $query->orderBy('last_message_at', 'desc')->paginate(25);

        // Append WhatsApp 24-hour service window metrics
        $conversations->getCollection()->transform(function ($conv) {
            $window = WhatsAppWindowHelper::getWindowDetails($conv);
            $lastMsg = $conv->messages->first();

            return [
                'id' => $conv->id,
                'contact' => [
                    'id' => $conv->contact->id,
                    'name' => $conv->contact->name,
                    'phone' => $conv->contact->phone,
                    'company' => $conv->contact->company,
                    'lead_score' => $conv->contact->lead_score,
                    'lead_category' => $conv->contact->lead_category,
                    'tags' => $conv->contact->tags,
                ],
                'assigned_user' => $conv->assignedUser ? [
                    'id' => $conv->assignedUser->id,
                    'name' => $conv->assignedUser->name,
                    'email' => $conv->assignedUser->email,
                    'role' => $conv->assignedUser->role,
                    'avatar' => $conv->assignedUser->avatar,
                    'team' => $conv->assignedUser->team ? [
                        'id' => $conv->assignedUser->team->id,
                        'name' => $conv->assignedUser->team->name,
                    ] : null,
                ] : null,
                'shared_users' => $conv->sharedUsers->map(function ($u) {
                    return [
                        'id' => $u->id,
                        'name' => $u->name,
                        'email' => $u->email,
                        'avatar' => $u->avatar,
                    ];
                }),
                'status' => $conv->status,
                'unread_count' => $conv->unread_count,
                'last_message' => $lastMsg ? [
                    'body' => $lastMsg->message,
                    'direction' => $lastMsg->direction,
                    'message_type' => $lastMsg->message_type,
                    'created_at' => $lastMsg->created_at->toIso8601String(),
                ] : null,
                'last_message_at' => $conv->last_message_at?->toIso8601String(),
                'whatsapp_window' => $window,
            ];
        });

        return response()->json($conversations);
    }

    /**
     * Show conversation details + Customer 360 overview.
     */
    public function show(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $request->user();

        if (!$this->userCanAccess($user, $conversation)) {
            return response()->json([
                'message' => 'Unauthorized. This conversation is not assigned to or shared with you.'
            ], 403);
        }

        // Mark as read
        $conversation->update(['unread_count' => 0]);

        $conversation->load([
            'contact.tags',
            'contact.deals.stage',
            'contact.tasks',
            'assignedUser.team:id,name',
            'sharedUsers:id,name,email,avatar',
        ]);

        $window = WhatsAppWindowHelper::getWindowDetails($conversation);

        return response()->json([
            'conversation' => [
                'id' => $conversation->id,
                'status' => $conversation->status,
                'assigned_user' => $conversation->assignedUser ? [
                    'id' => $conversation->assignedUser->id,
                    'name' => $conversation->assignedUser->name,
                    'email' => $conversation->assignedUser->email,
                    'role' => $conversation->assignedUser->role,
                    'avatar' => $conversation->assignedUser->avatar,
                    'team' => $conversation->assignedUser->team ? [
                        'id' => $conversation->assignedUser->team->id,
                        'name' => $conversation->assignedUser->team->name,
                    ] : null,
                ] : null,
                'shared_users' => $conversation->sharedUsers->map(function ($u) {
                    return [
                        'id' => $u->id,
                        'name' => $u->name,
                        'email' => $u->email,
                        'avatar' => $u->avatar,
                    ];
                }),
                'whatsapp_window' => $window,
            ],
            'customer_360' => [
                'id' => $conversation->contact->id,
                'name' => $conversation->contact->name,
                'phone' => $conversation->contact->phone,
                'email' => $conversation->contact->email,
                'company' => $conversation->contact->company,
                'location' => $conversation->contact->location,
                'status' => $conversation->contact->status,
                'lead_score' => $conversation->contact->lead_score,
                'lead_category' => $conversation->contact->lead_category,
                'tags' => $conversation->contact->tags,
                'deals' => $conversation->contact->deals,
                'tasks' => $conversation->contact->tasks,
            ],
        ]);
    }

    /**
     * Reassign conversation to a team agent or line manager, or unassign to admin queue.
     */
    public function assign(Request $request, Conversation $conversation): JsonResponse
    {
        $validated = $request->validate([
            'assigned_user_id' => 'nullable|exists:users,id',
        ]);

        $assignedUser = null;
        if (!empty($validated['assigned_user_id'])) {
            $assignedUser = User::where('tenant_id', $request->user()->tenant_id)
                ->with('team:id,name')
                ->findOrFail($validated['assigned_user_id']);
        }

        $conversation->update([
            'assigned_user_id' => $validated['assigned_user_id'] ?? null,
        ]);

        return response()->json([
            'message' => $assignedUser 
                ? "Conversation assigned to {$assignedUser->name}" . ($assignedUser->team ? " ({$assignedUser->team->name})" : "")
                : 'Conversation unassigned and moved to Admin Queue',
            'assigned_user' => $assignedUser ? [
                'id' => $assignedUser->id,
                'name' => $assignedUser->name,
                'email' => $assignedUser->email,
                'role' => $assignedUser->role,
                'avatar' => $assignedUser->avatar,
                'team' => $assignedUser->team ? [
                    'id' => $assignedUser->team->id,
                    'name' => $assignedUser->team->name,
                ] : null,
            ] : null,
        ]);
    }

    /**
     * Tag / share users on this conversation.
     */
    public function share(Request $request, Conversation $conversation): JsonResponse
    {
        $validated = $request->validate([
            'user_ids' => 'required|array',
            'user_ids.*' => 'integer|exists:users,id',
        ]);

        // Ensure users belong to the current tenant
        $validUsers = User::where('tenant_id', $request->user()->tenant_id)
            ->whereIn('id', $validated['user_ids'])
            ->pluck('id');

        // Attach with tenant_id in pivot
        $syncData = [];
        foreach ($validUsers as $userId) {
            $syncData[$userId] = ['tenant_id' => $request->user()->tenant_id];
        }

        $conversation->sharedUsers()->syncWithoutDetaching($syncData);

        return response()->json([
            'message' => 'Agents tagged and shared on conversation',
            'shared_users' => $conversation->sharedUsers()->get(['users.id', 'users.name', 'users.email', 'users.avatar']),
        ]);
    }

    /**
     * Remove a tagged/shared user from this conversation.
     */
    public function unshare(Request $request, Conversation $conversation, User $targetUser): JsonResponse
    {
        $conversation->sharedUsers()->detach($targetUser->id);

        return response()->json([
            'message' => 'Agent unshared from conversation',
            'shared_users' => $conversation->sharedUsers()->get(['users.id', 'users.name', 'users.email', 'users.avatar']),
        ]);
    }

    /**
     * Initiate or retrieve conversation for a contact.
     */
    public function initiateForContact(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'contact_id' => 'required|integer|exists:contacts,id',
        ]);

        $contact = Contact::where('tenant_id', $request->user()->tenant_id)->findOrFail($validated['contact_id']);

        $conversation = Conversation::firstOrCreate(
            [
                'tenant_id' => $request->user()->tenant_id,
                'contact_id' => $contact->id,
            ],
            [
                'assigned_user_id' => $request->user()->id,
                'status' => 'open',
                'unread_count' => 0,
                'last_message_at' => now(),
            ]
        );

        return $this->show($request, $conversation);
    }

    /**
     * Update conversation status.
     */
    public function updateStatus(Request $request, Conversation $conversation): JsonResponse
    {
        $validated = $request->validate([
            'status' => 'required|in:open,pending,closed,snoozed',
        ]);

        $conversation->update(['status' => $validated['status']]);

        return response()->json(['message' => 'Status updated successfully', 'status' => $conversation->status]);
    }
}
