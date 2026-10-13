<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Plan extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'slug',
        'price',
        'billing_cycle',
        'max_users',
        'max_contacts',
        'max_messages',
        'has_campaigns',
        'has_ai',
        'has_reports',
        'has_automations',
        'storage_limit_mb',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'has_campaigns' => 'boolean',
        'has_ai' => 'boolean',
        'has_reports' => 'boolean',
        'has_automations' => 'boolean',
    ];

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }
}
