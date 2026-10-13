<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DealController extends Controller
{
    /**
     * Create a deal (e.g. from WhatsApp inbox or Kanban).
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'pipeline_id' => 'required|exists:pipelines,id',
            'stage_id' => 'required|exists:pipeline_stages,id',
            'contact_id' => 'required|exists:contacts,id',
            'title' => 'required|string|max:255',
            'value' => 'required|numeric|min:0',
            'currency' => 'nullable|string|max:10',
            'user_id' => 'nullable|exists:users,id',
            'expected_close_date' => 'nullable|date',
        ]);

        $deal = Deal::create([
            'pipeline_id' => $validated['pipeline_id'],
            'stage_id' => $validated['stage_id'],
            'contact_id' => $validated['contact_id'],
            'user_id' => $validated['user_id'] ?? $request->user()->id,
            'title' => $validated['title'],
            'value' => $validated['value'],
            'currency' => $validated['currency'] ?? 'INR',
            'status' => 'open',
            'expected_close_date' => $validated['expected_close_date'] ?? null,
        ]);

        return response()->json([
            'message' => 'Deal created successfully',
            'data' => $deal->load(['stage', 'contact', 'user']),
        ], 201);
    }

    /**
     * Drag-and-drop Kanban stage update.
     */
    public function updateStage(Request $request, Deal $deal): JsonResponse
    {
        $validated = $request->validate([
            'stage_id' => 'required|exists:pipeline_stages,id',
            'status' => 'nullable|in:open,won,lost',
        ]);

        $deal->update([
            'stage_id' => $validated['stage_id'],
            'status' => $validated['status'] ?? $deal->status,
        ]);

        return response()->json([
            'message' => 'Deal stage updated',
            'data' => $deal->load(['stage', 'contact', 'user']),
        ]);
    }

    /**
     * Update deal details.
     */
    public function update(Request $request, Deal $deal): JsonResponse
    {
        $validated = $request->validate([
            'title' => 'sometimes|string|max:255',
            'value' => 'sometimes|numeric|min:0',
            'status' => 'sometimes|in:open,won,lost',
            'user_id' => 'nullable|exists:users,id',
            'expected_close_date' => 'nullable|date',
            'lost_reason' => 'nullable|string',
        ]);

        $deal->update($validated);

        return response()->json(['message' => 'Deal updated', 'data' => $deal]);
    }

    /**
     * Delete deal.
     */
    public function destroy(Deal $deal): JsonResponse
    {
        $deal->delete();

        return response()->json(['message' => 'Deal deleted']);
    }
}
