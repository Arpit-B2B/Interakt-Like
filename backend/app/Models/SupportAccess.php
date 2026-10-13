<?php

namespace App\Models;

use App\Models\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SupportAccess extends Model
{
    use HasFactory, BelongsToTenant;

    protected $table = 'support_access';

    protected $fillable = [
        'tenant_id',
        'granted_by_user_id',
        'accessed_by_user_id',
        'duration_hours',
        'expires_at',
        'status',
        'reason',
    ];

    protected $casts = [
        'expires_at' => 'datetime',
    ];

    public function grantedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'granted_by_user_id');
    }

    public function accessedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'accessed_by_user_id');
    }
}
