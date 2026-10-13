<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\Message;
use App\Services\WhatsApp\WhatsAppWindowHelper;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MessageController extends Controller
{
    /**
     * List message stream for a conversation.
     */
    public function index(Conversation $conversation): JsonResponse
    {
        $messages = $conversation->messages()
            ->with(['sender:id,name', 'attachments'])
            ->orderBy('created_at', 'asc')
            ->get();

        return response()->json($messages);
    }

    /**
     * Send outgoing message (enforces 24-hr service window intelligence).
     */
    public function send(Request $request, Conversation $conversation): JsonResponse
    {
        $validated = $request->validate([
            'message' => 'required|string',
            'message_type' => 'nullable|in:text,image,video,audio,document,template',
            'metadata' => 'nullable|array',
        ]);

        $msgType = $validated['message_type'] ?? 'text';

        // 24-Hour WhatsApp Service Window Check
        $window = WhatsAppWindowHelper::getWindowDetails($conversation);

        if (!$window['can_send_freeform'] && $msgType !== 'template') {
            return response()->json([
                'message' => 'WhatsApp 24-Hour Service Window is closed. You can only send approved WhatsApp Templates to reopen conversation.',
                'code' => 'WINDOW_EXPIRED',
                'window' => $window,
            ], 422);
        }

        $message = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $request->user()->id,
            'direction' => 'outbound',
            'message_type' => $msgType,
            'message' => $validated['message'],
            'status' => 'sent',
            'is_internal_note' => false,
            'metadata' => $validated['metadata'] ?? null,
        ]);

        $conversation->update([
            'last_message_at' => Carbon::now(),
        ]);

        return response()->json([
            'message' => 'Message sent successfully',
            'data' => $message->load('sender:id,name'),
        ], 201);
    }

    /**
     * Post internal note (@ rahul please check stock).
     * Customers never see internal notes; no 24h window constraint applies.
     */
    public function sendNote(Request $request, Conversation $conversation): JsonResponse
    {
        $validated = $request->validate([
            'message' => 'required|string',
        ]);

        $note = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $request->user()->id,
            'direction' => 'outbound',
            'message_type' => 'note',
            'message' => $validated['message'],
            'status' => 'sent',
            'is_internal_note' => true,
        ]);

        return response()->json([
            'message' => 'Internal note created',
            'data' => $note->load('sender:id,name'),
        ], 201);
    }
}
