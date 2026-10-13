<?php

namespace App\Http\Controllers;

use App\Models\Pipeline;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PipelineController extends Controller
{
    /**
     * Get pipeline stages and deals for Kanban board.
     */
    public function index(Request $request): JsonResponse
    {
        $pipeline = Pipeline::where('is_default', true)
            ->with(['stages.deals' => function ($q) {
                $q->with(['contact:id,name,phone,company', 'user:id,name'])
                  ->orderBy('created_at', 'desc');
            }])
            ->first();

        if (!$pipeline) {
            $pipeline = Pipeline::with(['stages.deals.contact', 'stages.deals.user'])->first();
        }

        return response()->json($pipeline);
    }
}
