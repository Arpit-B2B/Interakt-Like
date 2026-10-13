<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\ContactController;
use App\Http\Controllers\ConversationController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DealController;
use App\Http\Controllers\MessageController;
use App\Http\Controllers\PipelineController;
use App\Http\Controllers\SuperAdminController;
use App\Http\Controllers\TaskController;
use App\Http\Controllers\TeamController;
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

        // Shared WhatsApp Inbox & Messages
        Route::get('/conversations', [ConversationController::class, 'index']);
        Route::get('/conversations/{conversation}', [ConversationController::class, 'show']);
        Route::post('/conversations/{conversation}/assign', [ConversationController::class, 'assign']);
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

        // WhatsApp Integration Settings
        Route::get('/whatsapp/account', [WhatsAppController::class, 'account']);
        Route::post('/whatsapp/connect', [WhatsAppController::class, 'connect']);

        // Team Management
        Route::middleware('role:tenant_admin,manager')->group(function () {
            Route::get('/team', [TeamController::class, 'index']);
            Route::post('/team', [TeamController::class, 'store']);
            Route::put('/team/{user}', [TeamController::class, 'update']);
        });
    });

    /*
    |--------------------------------------------------------------------------
    | Platform Super Admin Routes
    |--------------------------------------------------------------------------
    */
    Route::prefix('super-admin')->middleware('role:super_admin')->group(function () {
        Route::get('/stats', [SuperAdminController::class, 'systemStats']);
        Route::get('/tenants', [SuperAdminController::class, 'tenants']);
        Route::put('/tenants/{tenant}/status', [SuperAdminController::class, 'updateTenantStatus']);
        Route::get('/plans', [SuperAdminController::class, 'plans']);
    });
});
