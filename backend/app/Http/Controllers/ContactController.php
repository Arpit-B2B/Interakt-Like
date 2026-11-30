<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ContactController extends Controller
{
    /**
     * List contacts with search and filtering.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $tenant = \App\Models\Tenant::find($user->tenant_id);
        $allowPhoneSearch = $tenant?->settings['allow_phone_search'] ?? true;
        $canSearchPhone = ($user->role !== 'agent') || $allowPhoneSearch;

        $query = Contact::with(['tags', 'owner:id,name']);

        if ($request->filled('search')) {
            $search = $request->query('search');
            $query->where(function ($q) use ($search, $canSearchPhone) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%")
                  ->orWhere('company', 'like', "%{$search}%");
                if ($canSearchPhone) {
                    $q->orWhere('phone', 'like', "%{$search}%");
                }
            });
        }

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        if ($request->filled('lead_category')) {
            $query->where('lead_category', $request->query('lead_category'));
        }

        $contacts = $query->orderBy('last_interaction_at', 'desc')->paginate(20);

        return response()->json($contacts);
    }

    /**
     * Create a new contact.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'required|string|max:30',
            'email' => 'nullable|email|max:255',
            'company' => 'nullable|string|max:255',
            'location' => 'nullable|string|max:255',
            'status' => 'nullable|in:lead,customer,inactive',
            'owner_id' => 'nullable|exists:users,id',
            'tag_ids' => 'nullable|array',
            'tag_ids.*' => 'exists:tags,id',
        ]);

        $contact = Contact::create([
            'name' => $validated['name'],
            'phone' => $validated['phone'],
            'email' => $validated['email'] ?? null,
            'company' => $validated['company'] ?? null,
            'location' => $validated['location'] ?? null,
            'status' => $validated['status'] ?? 'lead',
            'owner_id' => $validated['owner_id'] ?? $request->user()->id,
            'lead_score' => 15,
            'lead_category' => 'warm',
        ]);

        if (!empty($validated['tag_ids'])) {
            $contact->tags()->sync($validated['tag_ids']);
        }

        return response()->json(['message' => 'Contact created', 'data' => $contact->load('tags')], 201);
    }

    /**
     * Show contact with deals, tasks, conversations.
     */
    public function show(Contact $contact): JsonResponse
    {
        $contact->load(['tags', 'owner:id,name', 'deals.stage', 'tasks', 'conversations.assignedUser']);

        return response()->json($contact);
    }

    /**
     * Update contact.
     */
    public function update(Request $request, Contact $contact): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'phone' => 'sometimes|string|max:30',
            'email' => 'nullable|email|max:255',
            'company' => 'nullable|string|max:255',
            'location' => 'nullable|string|max:255',
            'status' => 'sometimes|in:lead,customer,inactive',
            'lead_score' => 'nullable|integer',
            'lead_category' => 'nullable|in:hot,warm,cold,dormant',
            'owner_id' => 'nullable|exists:users,id',
            'tag_ids' => 'nullable|array',
            'tag_ids.*' => 'exists:tags,id',
        ]);

        $contact->update($validated);

        if (isset($validated['tag_ids'])) {
            $contact->tags()->sync($validated['tag_ids']);
        }

        return response()->json(['message' => 'Contact updated', 'data' => $contact->load('tags')]);
    }

    /**
     * Delete contact.
     */
    public function destroy(Contact $contact): JsonResponse
    {
        $contact->delete();

        return response()->json(['message' => 'Contact deleted successfully']);
    }
}
