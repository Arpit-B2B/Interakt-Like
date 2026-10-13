<?php

namespace App\Http\Controllers;

use App\Models\WhatsAppAccount;
use App\Services\WhatsApp\WebhookService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class WhatsAppController extends Controller
{
    /**
     * Get tenant WhatsApp account connection details.
     */
    public function account(Request $request): JsonResponse
    {
        $account = WhatsAppAccount::where('tenant_id', $request->user()->tenant_id)->first();

        if (!$account) {
            return response()->json(['connected' => false, 'account' => null]);
        }

        return response()->json([
            'connected' => $account->status === 'connected',
            'account' => [
                'id' => $account->id,
                'phone_number_id' => $account->phone_number_id,
                'whatsapp_business_account_id' => $account->whatsapp_business_account_id,
                'display_phone_number' => $account->display_phone_number,
                'status' => $account->status,
                'connected_at' => $account->connected_at?->toIso8601String(),
            ],
        ]);
    }

    /**
     * Connect Meta WhatsApp Cloud API credentials.
     */
    public function connect(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'phone_number_id' => 'required|string',
            'whatsapp_business_account_id' => 'required|string',
            'display_phone_number' => 'required|string',
            'access_token' => 'required|string',
            'webhook_verify_token' => 'nullable|string',
        ]);

        $account = WhatsAppAccount::updateOrCreate(
            ['tenant_id' => $request->user()->tenant_id],
            [
                'phone_number_id' => $validated['phone_number_id'],
                'whatsapp_business_account_id' => $validated['whatsapp_business_account_id'],
                'display_phone_number' => $validated['display_phone_number'],
                'encrypted_access_token' => $validated['access_token'], // In production encrypt
                'webhook_verify_token' => $validated['webhook_verify_token'] ?? 'inerakt_webhook_secret_token',
                'status' => 'connected',
                'connected_at' => Carbon::now(),
            ]
        );

        return response()->json([
            'message' => 'WhatsApp Cloud API account connected successfully',
            'data' => $account,
        ]);
    }

    /**
     * Meta Webhook verification handshake (GET).
     */
    public function webhookVerify(Request $request): Response
    {
        $mode = $request->query('hub_mode', '');
        $token = $request->query('hub_verify_token', '');
        $challenge = $request->query('hub_challenge', '');

        $result = WebhookService::verify($mode, $token, $challenge);

        if ($result !== null) {
            return response($result, 200)->header('Content-Type', 'text/plain');
        }

        return response('Forbidden', 403);
    }

    /**
     * Meta Webhook incoming event ingestion (POST).
     */
    public function webhookReceive(Request $request): JsonResponse
    {
        $payload = $request->all();
        WebhookService::processEvent($payload);

        return response()->json(['status' => 'EVENT_RECEIVED'], 200);
    }
}
