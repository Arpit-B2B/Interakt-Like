<?php

namespace App\Services\WhatsApp;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\WhatsAppAccount;
use Carbon\Carbon;
use Illuminate\Support\Facades\Log;

class WebhookService
{
    /**
     * Verify incoming webhook challenge from Meta.
     */
    public static function verify(string $mode, string $token, string $challenge): ?string
    {
        $expectedToken = config('services.whatsapp.webhook_verify_token', 'inerakt_webhook_secret_token');

        if ($mode === 'subscribe' && $token === $expectedToken) {
            return $challenge;
        }

        // Check if any connected account has this verify token
        $account = WhatsAppAccount::withoutGlobalScopes()
            ->where('webhook_verify_token', $token)
            ->first();

        if ($account && $mode === 'subscribe') {
            return $challenge;
        }

        return null;
    }

    /**
     * Process incoming event payload from Meta WhatsApp Cloud API.
     */
    public static function processEvent(array $payload): void
    {
        $entries = $payload['entry'] ?? [];

        foreach ($entries as $entry) {
            $changes = $entry['changes'] ?? [];

            foreach ($changes as $change) {
                $value = $change['value'] ?? [];
                $metadata = $value['metadata'] ?? [];
                $phoneNumberId = $metadata['phone_number_id'] ?? null;

                if (!$phoneNumberId) {
                    continue;
                }

                // 1. Map phone_number_id to tenant
                $account = WhatsAppAccount::withoutGlobalScopes()
                    ->where('phone_number_id', $phoneNumberId)
                    ->first();

                if (!$account) {
                    Log::warning("WhatsApp Webhook: No account found for phone_number_id {$phoneNumberId}");
                    continue;
                }

                $tenantId = $account->tenant_id;

                // 2. Handle incoming messages
                if (!empty($value['messages'])) {
                    self::handleIncomingMessages($value, $tenantId);
                }

                // 3. Handle message status updates (sent, delivered, read, failed)
                if (!empty($value['statuses'])) {
                    self::handleStatusUpdates($value['statuses'], $tenantId);
                }
            }
        }
    }

    protected static function handleIncomingMessages(array $value, int $tenantId): void
    {
        $contactsData = $value['contacts'] ?? [];
        $profileName = $contactsData[0]['profile']['name'] ?? 'WhatsApp User';

        foreach ($value['messages'] as $msg) {
            $metaMessageId = $msg['id'] ?? null;
            $fromNumber = $msg['from'] ?? null;
            $type = $msg['type'] ?? 'text';

            if (!$fromNumber || !$metaMessageId) {
                continue;
            }

            // Prevent duplicate message recording
            $exists = Message::withoutGlobalScopes()
                ->where('tenant_id', $tenantId)
                ->where('meta_message_id', $metaMessageId)
                ->exists();

            if ($exists) {
                continue;
            }

            // Upsert Contact
            $contact = Contact::withoutGlobalScopes()
                ->firstOrCreate(
                    ['tenant_id' => $tenantId, 'phone' => $fromNumber],
                    [
                        'name' => $profileName,
                        'status' => 'lead',
                        'lead_score' => 20, // +20 for initiating chat
                        'lead_category' => 'warm',
                        'source' => 'WhatsApp Inbound',
                        'last_interaction_at' => Carbon::now(),
                    ]
                );

            $contact->update(['last_interaction_at' => Carbon::now()]);

            // Upsert Conversation
            $conversation = Conversation::withoutGlobalScopes()
                ->firstOrCreate(
                    ['tenant_id' => $tenantId, 'contact_id' => $contact->id],
                    [
                        'status' => 'open',
                        'unread_count' => 0,
                    ]
                );

            // WhatsApp 24-Hour Window update
            $conversation->update([
                'status' => 'open',
                'last_message_at' => Carbon::now(),
                'window_expires_at' => Carbon::now()->addHours(24),
                'unread_count' => $conversation->unread_count + 1,
            ]);

            // Extract message body based on type
            $textBody = '';
            if ($type === 'text') {
                $textBody = $msg['text']['body'] ?? '';
            } elseif ($type === 'image') {
                $textBody = $msg['image']['caption'] ?? '[Image]';
            } elseif ($type === 'document') {
                $textBody = $msg['document']['filename'] ?? '[Document]';
            } else {
                $textBody = '[' . ucfirst($type) . ' message]';
            }

            // Create Message
            Message::withoutGlobalScopes()->create([
                'tenant_id' => $tenantId,
                'conversation_id' => $conversation->id,
                'sender_id' => null, // Inbound customer message
                'direction' => 'inbound',
                'message_type' => $type === 'text' ? 'text' : 'document',
                'message' => $textBody,
                'status' => 'delivered',
                'meta_message_id' => $metaMessageId,
                'is_internal_note' => false,
                'metadata' => $msg,
            ]);
        }
    }

    protected static function handleStatusUpdates(array $statuses, int $tenantId): void
    {
        foreach ($statuses as $statusObj) {
            $metaMessageId = $statusObj['id'] ?? null;
            $newStatus = $statusObj['status'] ?? null; // sent, delivered, read, failed

            if (!$metaMessageId || !$newStatus) {
                continue;
            }

            Message::withoutGlobalScopes()
                ->where('tenant_id', $tenantId)
                ->where('meta_message_id', $metaMessageId)
                ->update(['status' => $newStatus]);
        }
    }
}
