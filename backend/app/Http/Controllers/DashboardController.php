<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\Conversation;
use App\Models\Deal;
use App\Models\Task;
use App\Services\RevenueRiskService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    /**
     * Executive overview statistics.
     */
    public function stats(Request $request): JsonResponse
    {
        $tenantId = $request->user()->tenant_id;
        $today = Carbon::today();
        $now = Carbon::now();

        $totalConversations = Conversation::count();
        $activeConversations = Conversation::where('status', 'open')->count();
        $unreadConversations = Conversation::where('unread_count', '>', 0)->count();

        $newLeads = Contact::where('status', 'lead')->count();
        $totalCustomers = Contact::where('status', 'customer')->count();

        $openDeals = Deal::where('status', 'open')->count();
        $wonDeals = Deal::where('status', 'won')->count();
        $wonRevenue = Deal::where('status', 'won')->sum('value');
        $pipelineValue = Deal::where('status', 'open')->sum('value');

        $followUpsToday = Task::where('type', 'follow_up')
            ->where('status', 'pending')
            ->whereDate('due_date', $today)
            ->count();

        $overdueFollowUps = Task::where('type', 'follow_up')
            ->where('status', 'pending')
            ->where('due_date', '<', $now)
            ->count();

        return response()->json([
            'conversations' => [
                'total' => $totalConversations,
                'active' => $activeConversations,
                'unread' => $unreadConversations,
            ],
            'crm' => [
                'leads' => $newLeads,
                'customers' => $totalCustomers,
                'open_deals' => $openDeals,
                'won_deals' => $wonDeals,
                'won_revenue' => (float) $wonRevenue,
                'pipeline_value' => (float) $pipelineValue,
            ],
            'tasks' => [
                'follow_ups_today' => $followUpsToday,
                'overdue_follow_ups' => $overdueFollowUps,
            ],
            'metrics' => [
                'avg_response_time' => '4m 30s',
                'conversion_rate' => $totalConversations > 0 ? round(($wonDeals / $totalConversations) * 100, 1) . '%' : '0%',
            ],
        ]);
    }

    /**
     * Revenue at Risk analysis.
     */
    public function revenueRisk(Request $request): JsonResponse
    {
        $tenantId = $request->user()->tenant_id;
        $riskData = RevenueRiskService::calculate($tenantId);

        return response()->json($riskData);
    }
}
