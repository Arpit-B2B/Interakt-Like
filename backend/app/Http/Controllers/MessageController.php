<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Models\User;
use App\Services\WhatsApp\WhatsAppWindowHelper;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MessageController extends Controller
{
    /**
     * Check conversation access for the authenticated user.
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

        // Team leader hierarchy check
        if ($conversation->assigned_user_id) {
            $subordinateIds = $user->getSubordinateUserIds();
            if (in_array($conversation->assigned_user_id, $subordinateIds)) {
                return true;
            }
        }

        // Unassigned chat check
        if ($conversation->assigned_user_id === null && ($user->isTeamLeader() || $user->hasPermission('manage_team'))) {
            return true;
        }

        return false;
    }

    /**
     * List message stream for a conversation.
     */
    public function index(Request $request, Conversation $conversation): JsonResponse
    {
        if (!$this->userCanAccess($request->user(), $conversation)) {
            return response()->json(['message' => 'Unauthorized conversation access.'], 403);
        }

        $messages = $conversation->messages()
            ->with(['sender:id,name,avatar', 'attachments'])
            ->orderBy('created_at', 'asc')
            ->get();

        return response()->json($messages);
    }

    /**
     * Send outgoing message or upload file attachment (enforces 24-hr service window intelligence).
     */
    public function send(Request $request, Conversation $conversation): JsonResponse
    {
        if (!$this->userCanAccess($request->user(), $conversation)) {
            return response()->json(['message' => 'Unauthorized conversation access.'], 403);
        }

        $validated = $request->validate([
            'message' => 'nullable|string',
            'message_type' => 'nullable|in:text,image,video,audio,document,template',
            'metadata' => 'nullable|array',
            'file' => 'nullable|file|max:25600', // max 25MB
            'attachment' => 'nullable|file|max:25600',
        ]);

        $hasFile = $request->hasFile('file') || $request->hasFile('attachment');

        if (!$hasFile && empty($validated['message'])) {
            return response()->json(['message' => 'Please provide a message or attach a file.'], 422);
        }

        $msgType = $validated['message_type'] ?? ($hasFile ? 'document' : 'text');

        // 24-Hour WhatsApp Service Window Check
        $window = WhatsAppWindowHelper::getWindowDetails($conversation);

        if (!$window['can_send_freeform'] && $msgType !== 'template') {
            return response()->json([
                'message' => 'WhatsApp 24-Hour Service Window is closed. You can only send approved WhatsApp Templates to reopen conversation.',
                'code' => 'WINDOW_EXPIRED',
                'window' => $window,
            ], 422);
        }

        $attachmentData = null;
        if ($hasFile) {
            $uploaded = $request->file('file') ?? $request->file('attachment');
            $origName = $uploaded->getClientOriginalName();
            $mime = $uploaded->getClientMimeType();
            $size = $uploaded->getSize();

            // Detect type
            if (str_starts_with($mime, 'image/')) {
                $msgType = 'image';
            } elseif (str_starts_with($mime, 'audio/')) {
                $msgType = 'audio';
            } elseif (str_starts_with($mime, 'video/')) {
                $msgType = 'video';
            } else {
                $msgType = 'document';
            }

            // Store file in public disk
            $path = $uploaded->store("attachments/{$request->user()->tenant_id}/" . date('Y/m'), 'public');
            $publicUrl = '/storage/' . $path;

            $attachmentData = [
                'file_name' => $origName,
                'file_path' => $publicUrl,
                'file_type' => $mime,
                'file_size' => $size,
            ];
        }

        $message = Message::create([
            'tenant_id' => $request->user()->tenant_id,
            'conversation_id' => $conversation->id,
            'sender_id' => $request->user()->id,
            'direction' => 'outbound',
            'message_type' => $msgType,
            'message' => $validated['message'] ?? ($attachmentData['file_name'] ?? ''),
            'status' => 'sent',
            'is_internal_note' => false,
            'metadata' => array_merge($validated['metadata'] ?? [], $attachmentData ? [
                'attachment_url' => $attachmentData['file_path'],
                'file_name' => $attachmentData['file_name'],
                'file_size' => $attachmentData['file_size'],
                'mime_type' => $attachmentData['file_type'],
            ] : []),
        ]);

        if ($attachmentData) {
            MessageAttachment::create([
                'tenant_id' => $request->user()->tenant_id,
                'message_id' => $message->id,
                'file_name' => $attachmentData['file_name'],
                'file_path' => $attachmentData['file_path'],
                'file_type' => $attachmentData['file_type'],
                'file_size' => $attachmentData['file_size'],
            ]);
        }

        $conversation->update([
            'last_message_at' => Carbon::now(),
        ]);

        return response()->json([
            'message' => 'Message sent successfully',
            'data' => $message->load(['sender:id,name,avatar', 'attachments']),
        ], 201);
    }

    /**
     * Post internal note (@ rahul please check stock).
     * Customers never see internal notes; no 24h window constraint applies.
     */
    public function sendNote(Request $request, Conversation $conversation): JsonResponse
    {
        if (!$this->userCanAccess($request->user(), $conversation)) {
            return response()->json(['message' => 'Unauthorized conversation access.'], 403);
        }

        $validated = $request->validate([
            'message' => 'required|string',
        ]);

        $note = Message::create([
            'tenant_id' => $request->user()->tenant_id,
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
            'data' => $note->load('sender:id,name,avatar'),
        ], 201);
    }
}
