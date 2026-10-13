<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class TenantMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (!$user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if ($user->role === 'super_admin') {
            return $next($request);
        }

        if (!$user->tenant_id || !$user->tenant) {
            return response()->json(['message' => 'User does not belong to any active workspace.'], 403);
        }

        if ($user->tenant->status === 'suspended') {
            return response()->json(['message' => 'Your workspace account has been suspended. Please contact support.'], 403);
        }

        return $next($request);
    }
}
