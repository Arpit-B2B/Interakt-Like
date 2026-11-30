<?php

namespace App\Models\Scopes;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;
use Illuminate\Support\Facades\Auth;

class TenantScope implements Scope
{
    /**
     * Apply the scope to a given Eloquent query builder.
     * Note: Commented out for in-house single-organization deployment.
     */
    public function apply(Builder $builder, Model $model): void
    {
        /*
        |--------------------------------------------------------------------------
        | MULTI-TENANT QUERY FILTER (COMMENTED OUT FOR IN-HOUSE USE)
        |--------------------------------------------------------------------------
        | To use this project in-house for a single organization, multi-tenancy
        | isolation is disabled so all queries operate on the unified organization
        | database. Uncomment the block below to re-enable strict tenant segregation.
        |
        if (Auth::check()) {
            $user = Auth::user();

            // If super admin and no active tenant context requested, skip scoping
            if ($user->role === 'super_admin' && empty($user->tenant_id)) {
                return;
            }

            if ($user->tenant_id) {
                $builder->where($model->getTable() . '.tenant_id', $user->tenant_id);
            }
        }
        */
    }
}
