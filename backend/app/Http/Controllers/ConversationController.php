<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\User;
use App\Services\WhatsApp\WhatsAppWindowHelper;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ConversationController extends Controller
{
    /**
     * List conversations with search, filtering and 24h window intelligence.
     */
    public function index(Request $request): JsonResponse
    {
        $query = Conversation::with(['contact.tags', 'assignedUser', 'messages' => function ($q) {
            $q->latest()->limit(1);
        }]);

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
            $query->where('assigned_user_id', $request->user()->id);
        }

        // Search contact name, phone, or company
        if ($request->filled('search')) {
            $search = $request->query('search');
            $query->whereHas('contact', function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('phone', 'like', "%{$search}%")
                  ->orWhere('company', 'like', "%{$search}%");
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
                ] : null,
                'status' => $conv->status,
                'unread_count' => $conv->unread_count,
                'last_message' => $lastMsg ? [
                    'body' => $lastMsg->message,
                    'direction' => $lastMsg->direction,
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
    public function show(Conversation $conversation): JsonResponse
    {
        // Mark as read
        $conversation->update(['unread_count' => 0]);

        $conversation->load([
            'contact.tags',
            'contact.deals.stage',
            'contact.tasks',
            'assignedUser',
        ]);

        $window = WhatsAppWindowHelper::getWindowDetails($conversation);

        return response()->json([
            'conversation' => [
                'id' => $conversation->id,
                'status' => $conversation->status,
                'assigned_user' => $conversation->assignedUser,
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
     * Reassign conversation to a team agent.
     */
    public function assign(Request $request, Conversation $conversation): JsonResponse
    {
        $validated = $request->validate([
            'assigned_user_id' => 'nullable|exists:users,id',
        ]);

        $conversation->update([
            'assigned_user_id' => $validated['assigned_user_id'],
        ]);

        return response()->json([
            'message' => 'Conversation reassigned successfully',
            'assigned_user' => $conversation->assignedUser,
        ]);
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
