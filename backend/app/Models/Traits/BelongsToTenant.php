<?php

namespace App\Models\Traits;

use App\Models\Scopes\TenantScope;
use App\Models\Tenant;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Auth;

trait BelongsToTenant
{
    /**
     * Boot the trait to attach global tenant scope and auto-assign tenant_id.
     * Note: Multi-tenant global scoping has been commented out for in-house single-organization use.
     */
    protected static function bootBelongsToTenant(): void
    {
        /*
        |--------------------------------------------------------------------------
        | MULTI-TENANT GLOBAL SCOPE (COMMENTED OUT FOR IN-HOUSE SINGLE-ORGANIZATION)
        |--------------------------------------------------------------------------
        | In this in-house setup, all team members share the unified in-house
        | database records. Uncomment below if re-enabling multi-tenant SaaS isolation.
        */
        // static::addGlobalScope(new TenantScope());

        static::creating(function ($model) {
            // Bind to authenticated user's organization or default in-house organization (tenant_id = 1)
            if (empty($model->tenant_id)) {
                $model->tenant_id = (Auth::check() && Auth::user()->tenant_id)
                    ? Auth::user()->tenant_id
                    : 1;
            }
        });
    }

    /**
     * Relationship to tenant / organization.
     */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }
}
