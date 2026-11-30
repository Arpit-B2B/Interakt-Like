<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\ContactController;
use App\Http\Controllers\ConversationController;
use App\Http\Controllers\CrmIntegrationController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DealController;
use App\Http\Controllers\MessageController;
use App\Http\Controllers\PipelineController;
use App\Http\Controllers\SettingsController;
use App\Http\Controllers\SubscriptionController;
use App\Http\Controllers\SuperAdminController;
use App\Http\Controllers\TaskController;
use App\Http\Controllers\TeamController;
use App\Http\Controllers\TemplateController;
use App\Http\Controllers\WhatsAppController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public Routes
|--------------------------------------------------------------------------
*/
Route::prefix('auth')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/register', [AuthController::class, 'register']);
});

// Meta WhatsApp Cloud API Webhooks
Route::get('/webhooks/whatsapp', [WhatsAppController::class, 'webhookVerify']);
Route::post('/webhooks/whatsapp', [WhatsAppController::class, 'webhookReceive']);

/*
|--------------------------------------------------------------------------
| Authenticated User Routes (Sanctum)
|--------------------------------------------------------------------------
*/
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::put('/auth/profile', [AuthController::class, 'updateProfile']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);

    /*
    |--------------------------------------------------------------------------
    | Tenant Isolated Routes (Strict Multi-Tenant Scoping)
    |--------------------------------------------------------------------------
    */
    Route::middleware('tenant')->group(function () {
        // Dashboard & Intelligence
        Route::get('/dashboard/stats', [DashboardController::class, 'stats']);
        Route::get('/dashboard/revenue-risk', [DashboardController::class, 'revenueRisk']);

        // Shared WhatsApp Inbox, Tagging & Messages
        Route::get('/conversations', [ConversationController::class, 'index']);
        Route::post('/conversations/initiate', [ConversationController::class, 'initiateForContact']);
        Route::get('/conversations/{conversation}', [ConversationController::class, 'show']);
        Route::post('/conversations/{conversation}/assign', [ConversationController::class, 'assign']);
        Route::post('/conversations/{conversation}/share', [ConversationController::class, 'share']);
        Route::delete('/conversations/{conversation}/share/{targetUser}', [ConversationController::class, 'unshare']);
        Route::put('/conversations/{conversation}/status', [ConversationController::class, 'updateStatus']);
        Route::get('/conversations/{conversation}/messages', [MessageController::class, 'index']);
        Route::post('/conversations/{conversation}/messages', [MessageController::class, 'send']);
        Route::post('/conversations/{conversation}/notes', [MessageController::class, 'sendNote']);

        // CRM: Contacts
        Route::apiResource('contacts', ContactController::class);

        // Sales Pipeline & Deals
        Route::get('/pipeline', [PipelineController::class, 'index']);
        Route::post('/deals', [DealController::class, 'store']);
        Route::put('/deals/{deal}/stage', [DealController::class, 'updateStage']);
        Route::put('/deals/{deal}', [DealController::class, 'update']);
        Route::delete('/deals/{deal}', [DealController::class, 'destroy']);

        // Tasks & Follow-ups
        Route::get('/tasks', [TaskController::class, 'index']);
        Route::post('/tasks', [TaskController::class, 'store']);
        Route::put('/tasks/{task}/status', [TaskController::class, 'updateStatus']);

        // General Workspace & Branding Settings
        Route::get('/tenant/settings', [SettingsController::class, 'getGeneral']);
        Route::put('/tenant/settings', [SettingsController::class, 'updateGeneral']);

        // WhatsApp Integration Settings
        Route::get('/whatsapp/account', [WhatsAppController::class, 'account']);
        Route::post('/whatsapp/connect', [WhatsAppController::class, 'connect']);

        // Subscription & Pricing Plans
        Route::get('/subscription/plans', [SubscriptionController::class, 'plans']);
        Route::get('/subscription/current', [SubscriptionController::class, 'current']);
        Route::post('/subscription/switch', [SubscriptionController::class, 'switch']);

        // Team & Role/Permissions Management
        Route::get('/team/permissions', [TeamController::class, 'permissions']);
        Route::get('/team', [TeamController::class, 'index']);
        Route::get('/teams', [TeamController::class, 'listTeams']);
        Route::middleware('role:tenant_admin,manager')->group(function () {
            Route::post('/team', [TeamController::class, 'store']);
            Route::put('/team/{user}', [TeamController::class, 'update']);
            Route::put('/team/{user}/permissions', [TeamController::class, 'updatePermissions']);

            // Department & Team Hierarchy
            Route::post('/teams', [TeamController::class, 'storeTeam']);
            Route::put('/teams/{team}', [TeamController::class, 'updateTeam']);
            Route::delete('/teams/{team}', [TeamController::class, 'destroyTeam']);
            Route::post('/teams/{team}/members', [TeamController::class, 'assignTeamMember']);
            Route::delete('/teams/{team}/members/{user}', [TeamController::class, 'removeTeamMember']);
        });

        // WhatsApp Message Templates (Manual Creation & Meta Approval Direct Submission)
        Route::get('/templates', [TemplateController::class, 'index']);
        Route::post('/templates', [TemplateController::class, 'store']);
        Route::post('/templates/{template}/submit', [TemplateController::class, 'submit']);
        Route::post('/templates/{template}/sync', [TemplateController::class, 'sync']);
        Route::delete('/templates/{template}', [TemplateController::class, 'destroy']);

        // External CRM Integration (DealSync Port / Bearer Token & Tenant Mapping)
        Route::get('/integrations/crm', [CrmIntegrationController::class, 'getConfig']);
        Route::post('/integrations/crm', [CrmIntegrationController::class, 'updateConfig']);
        Route::post('/integrations/crm/test', [CrmIntegrationController::class, 'testConnection']);
        Route::post('/integrations/crm/sync', [CrmIntegrationController::class, 'sync']);
    });

    /*
    |--------------------------------------------------------------------------
    | Platform Super Admin Routes (Commented out for in-house organization use)
    |--------------------------------------------------------------------------
    | Multi-tenant operator console routes commented out because this project
    | is deployed in-house for a single organization.
    |
    Route::prefix('super-admin')->middleware('role:super_admin')->group(function () {
        Route::get('/stats', [SuperAdminController::class, 'systemStats']);
        Route::get('/tenants', [SuperAdminController::class, 'tenants']);
        Route::put('/tenants/{tenant}/status', [SuperAdminController::class, 'updateTenantStatus']);
        Route::get('/plans', [SuperAdminController::class, 'plans']);
    });
    */
});
