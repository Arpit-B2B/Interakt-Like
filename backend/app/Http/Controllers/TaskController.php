<?php

namespace App\Http\Controllers;

use App\Models\Task;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TaskController extends Controller
{
    /**
     * List tasks.
     */
    public function index(Request $request): JsonResponse
    {
        $query = Task::with(['contact:id,name,phone', 'deal:id,title', 'assignedUser:id,name']);

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        if ($request->filled('type')) {
            $query->where('type', $request->query('type'));
        }

        $tasks = $query->orderBy('due_date', 'asc')->get();

        return response()->json($tasks);
    }

    /**
     * Create a task or follow-up.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'type' => 'required|in:call,follow_up,quotation,meeting,reminder,other',
            'contact_id' => 'nullable|exists:contacts,id',
            'deal_id' => 'nullable|exists:deals,id',
            'assigned_user_id' => 'nullable|exists:users,id',
            'due_date' => 'nullable|date',
            'priority' => 'nullable|in:low,medium,high,urgent',
            'description' => 'nullable|string',
        ]);

        $task = Task::create([
            'title' => $validated['title'],
            'type' => $validated['type'],
            'contact_id' => $validated['contact_id'] ?? null,
            'deal_id' => $validated['deal_id'] ?? null,
            'assigned_user_id' => $validated['assigned_user_id'] ?? $request->user()->id,
            'due_date' => $validated['due_date'] ?? null,
            'priority' => $validated['priority'] ?? 'medium',
            'status' => 'pending',
            'description' => $validated['description'] ?? null,
        ]);

        return response()->json([
            'message' => 'Task scheduled successfully',
            'data' => $task->load(['contact', 'deal', 'assignedUser']),
        ], 201);
    }

    /**
     * Update task status (pending/completed).
     */
    public function updateStatus(Request $request, Task $task): JsonResponse
    {
        $validated = $request->validate([
            'status' => 'required|in:pending,completed,cancelled',
        ]);

        $task->update(['status' => $validated['status']]);

        return response()->json(['message' => 'Task updated', 'data' => $task]);
    }
}
