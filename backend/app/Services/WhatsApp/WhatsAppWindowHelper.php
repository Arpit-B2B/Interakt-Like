<?php

namespace App\Services\WhatsApp;

use App\Models\Conversation;
use Carbon\Carbon;

class WhatsAppWindowHelper
{
    /**
     * Compute WhatsApp 24-hour service window details for a conversation.
     *
     * @param Conversation $conversation
     * @return array
     */
    public static function getWindowDetails(Conversation $conversation): array
    {
        $expiresAt = $conversation->window_expires_at;

        if (!$expiresAt) {
            return [
                'is_active' => false,
                'status' => 'closed',
                'seconds_remaining' => 0,
                'time_remaining_formatted' => '0m',
                'warning' => '24-Hour Window Closed. Only approved WhatsApp templates can be sent.',
                'can_send_freeform' => false,
                'expires_at' => null,
            ];
        }

        $now = Carbon::now();

        if ($now->greaterThanOrEqualTo($expiresAt)) {
            return [
                'is_active' => false,
                'status' => 'closed',
                'seconds_remaining' => 0,
                'time_remaining_formatted' => '0m',
                'warning' => '24-Hour Window Closed. Only approved WhatsApp templates can be sent.',
                'can_send_freeform' => false,
                'expires_at' => $expiresAt->toIso8601String(),
            ];
        }

        $diffInSeconds = $now->diffInSeconds($expiresAt);
        $hours = floor($diffInSeconds / 3600);
        $minutes = floor(($diffInSeconds % 3600) / 60);

        $formatted = $hours > 0 ? "{$hours}h {$minutes}m" : "{$minutes}m";

        $isExpiringSoon = $diffInSeconds <= 1800; // 30 minutes

        return [
            'is_active' => true,
            'status' => $isExpiringSoon ? 'expiring_soon' : 'active',
            'seconds_remaining' => $diffInSeconds,
            'time_remaining_formatted' => $formatted,
            'warning' => $isExpiringSoon ? "Window expires in {$formatted}. Send pending messages or quotations soon." : null,
            'can_send_freeform' => true,
            'expires_at' => $expiresAt->toIso8601String(),
        ];
    }
}
