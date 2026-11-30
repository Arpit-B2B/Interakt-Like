<?php

namespace App\Models;

use App\Models\Traits\BelongsToTenant;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Conversation extends Model
{
    use HasFactory, BelongsToTenant;

    protected $fillable = [
        'tenant_id',
        'contact_id',
        'assigned_user_id',
        'status',
        'last_message_at',
        'window_expires_at',
        'unread_count',
    ];

    protected $casts = [
        'last_message_at' => 'datetime',
        'window_expires_at' => 'datetime',
        'unread_count' => 'integer',
    ];

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function assignedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_user_id');
    }

    public function sharedUsers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'conversation_user')->withTimestamps();
    }

    public function messages(): HasMany
    {
        return $this->hasMany(Message::class);
    }

    public function isWindowActive(): bool
    {
        if (!$this->window_expires_at) {
            return false;
        }

        return Carbon::now()->lessThan($this->window_expires_at);
    }

    public function getWindowSecondsRemainingAttribute(): int
    {
        if (!$this->isWindowActive()) {
            return 0;
        }

        return (int) Carbon::now()->diffInSeconds($this->window_expires_at, false);
    }
}
