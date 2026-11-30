<?php

namespace App\Http\Controllers;

use App\Models\Pipeline;
use App\Models\PipelineStage;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Tenant;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /**
     * User login.
     */
    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
        ]);

        $user = User::with('tenant')->where('email', $validated['email'])->first();

        if (!$user || !Hash::check($validated['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials do not match our records.'],
            ]);
        }

        if ($user->status !== 'active') {
            return response()->json(['message' => 'Your account is deactivated.'], 403);
        }

        // In-house deployment: ensure user is bound to the in-house organization
        if (!$user->tenant_id) {
            $defaultTenant = Tenant::first();
            if ($defaultTenant) {
                $user->tenant_id = $defaultTenant->id;
                $user->save();
                $user->load('tenant');
            }
        }

        if ($user->tenant && $user->tenant->status === 'suspended') {
            return response()->json(['message' => 'Your company workspace has been suspended. Please contact support.'], 403);
        }

        // Generate Sanctum token
        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'message' => 'Logged in successfully',
            'token' => $token,
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'status' => $user->status,
                'avatar' => $user->avatar,
                'phone' => $user->phone,
                'permissions' => $user->permissions ?? [],
                'tenant_id' => $user->tenant_id,
                'tenant_name' => $user->tenant?->name,
            ],
            'tenant' => $user->tenant ? [
                'id' => $user->tenant->id,
                'name' => $user->tenant->name,
                'slug' => $user->tenant->slug,
                'settings' => $user->tenant->settings ?? [],
            ] : null,
        ]);
    }

    /**
     * Tenant registration with initial Tenant Admin account.
     */
    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'company_name' => 'required|string|max:255',
            'industry' => 'nullable|string|max:100',
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8|confirmed',
        ]);

        return DB::transaction(function () use ($validated) {
            // 1. Create Tenant
            $slug = Str::slug($validated['company_name']);
            if (Tenant::where('slug', $slug)->exists()) {
                $slug = $slug . '-' . Str::lower(Str::random(4));
            }

            $tenant = Tenant::create([
                'name' => $validated['company_name'],
                'slug' => $slug,
                'industry' => $validated['industry'] ?? 'General',
                'status' => 'active',
                'settings' => [
                    'logo_url' => null,
                    'currency' => 'INR',
                    'timezone' => 'Asia/Kolkata',
                    'support_email' => $validated['email'],
                    'support_phone' => null,
                ],
                'trial_ends_at' => Carbon::now()->addDays(14),
            ]);

            // 2. Create default Pipeline & Stages
            $pipeline = Pipeline::withoutGlobalScopes()->create([
                'tenant_id' => $tenant->id,
                'name' => 'Standard Sales Pipeline',
                'is_default' => true,
            ]);

            $stages = [
                ['name' => 'New Lead', 'order' => 1, 'color' => '#3B82F6'],
                ['name' => 'Qualified', 'order' => 2, 'color' => '#6366F1'],
                ['name' => 'Quotation Sent', 'order' => 3, 'color' => '#F59E0B'],
                ['name' => 'Negotiation', 'order' => 4, 'color' => '#EC4899'],
                ['name' => 'Won', 'order' => 5, 'color' => '#10B981'],
                ['name' => 'Lost', 'order' => 6, 'color' => '#EF4444'],
            ];

            foreach ($stages as $stage) {
                PipelineStage::withoutGlobalScopes()->create([
                    'tenant_id' => $tenant->id,
                    'pipeline_id' => $pipeline->id,
                    'name' => $stage['name'],
                    'order' => $stage['order'],
                    'color' => $stage['color'],
                ]);
            }

            // 3. Attach default starter plan subscription
            $starterPlan = Plan::firstOrCreate(
                ['slug' => 'starter'],
                [
                    'name' => 'Starter Plan',
                    'price' => 2499,
                    'price_yearly' => 23990,
                    'billing_cycle' => 'monthly',
                    'max_users' => 5,
                    'max_contacts' => 2500,
                    'max_messages' => 10000,
                    'has_campaigns' => true,
                    'has_ai' => false,
                    'has_reports' => true,
                ]
            );

            Subscription::withoutGlobalScopes()->create([
                'tenant_id' => $tenant->id,
                'plan_id' => $starterPlan->id,
                'status' => 'trialing',
                'billing_cycle' => 'monthly',
                'starts_at' => Carbon::now(),
                'trial_ends_at' => Carbon::now()->addDays(14),
            ]);

            // 4. Create Tenant Admin
            $user = User::create([
                'tenant_id' => $tenant->id,
                'name' => $validated['name'],
                'email' => $validated['email'],
                'password' => $validated['password'],
                'role' => 'tenant_admin',
                'status' => 'active',
                'permissions' => [
                    'view_all_chats',
                    'manage_contacts',
                    'delete_contacts',
                    'manage_deals',
                    'manage_team',
                    'manage_settings',
                    'send_templates',
                    'view_reports',
                ],
            ]);

            $token = $user->createToken('auth_token')->plainTextToken;

            return response()->json([
                'message' => 'Workspace and admin account registered successfully',
                'token' => $token,
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'role' => $user->role,
                    'permissions' => $user->permissions,
                    'tenant_id' => $tenant->id,
                    'tenant_name' => $tenant->name,
                ],
                'tenant' => [
                    'id' => $tenant->id,
                    'name' => $tenant->name,
                    'slug' => $tenant->slug,
                    'settings' => $tenant->settings,
                ],
            ], 201);
        });
    }

    /**
     * Get authenticated user profile and workspace info.
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load(['tenant.subscription.plan']);

        // In-house deployment: ensure user is bound to primary organization
        if (!$user->tenant) {
            $defaultTenant = Tenant::first();
            if ($defaultTenant) {
                $user->tenant_id = $defaultTenant->id;
                $user->save();
                $user->load(['tenant.subscription.plan']);
            }
        }

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'status' => $user->status,
                'avatar' => $user->avatar,
                'phone' => $user->phone,
                'permissions' => $user->permissions ?? [],
                'tenant_id' => $user->tenant_id,
            ],
            'tenant' => $user->tenant ? [
                'id' => $user->tenant->id,
                'name' => $user->tenant->name,
                'slug' => $user->tenant->slug,
                'industry' => $user->tenant->industry,
                'status' => $user->tenant->status,
                'settings' => $user->tenant->settings ?? [],
                'trial_ends_at' => $user->tenant->trial_ends_at,
                'plan' => $user->tenant->subscription?->plan?->name ?? 'Starter Plan',
                'billing_cycle' => $user->tenant->subscription?->billing_cycle ?? 'monthly',
            ] : null,
        ]);
    }

    /**
     * Update user profile (name, email, phone, avatar, password).
     */
    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->user();

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'phone' => 'nullable|string|max:30',
            'avatar' => 'nullable|string|max:2048',
            'current_password' => 'nullable|required_with:password|string',
            'password' => 'nullable|string|min:8|confirmed',
        ]);

        if (!empty($validated['password'])) {
            if (!Hash::check($validated['current_password'], $user->password)) {
                throw ValidationException::withMessages([
                    'current_password' => ['The current password entered is incorrect.'],
                ]);
            }
            $user->password = $validated['password'];
        }

        $user->name = $validated['name'];
        $user->email = $validated['email'];
        $user->phone = $validated['phone'] ?? $user->phone;
        $user->avatar = $validated['avatar'] ?? $user->avatar;
        $user->save();

        return response()->json([
            'message' => 'Profile updated successfully',
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'status' => $user->status,
                'avatar' => $user->avatar,
                'phone' => $user->phone,
                'permissions' => $user->permissions ?? [],
                'tenant_id' => $user->tenant_id,
            ],
        ]);
    }

    /**
     * User logout.
     */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Logged out successfully']);
    }
}
