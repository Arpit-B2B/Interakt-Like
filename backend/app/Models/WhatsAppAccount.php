<?php

namespace App\Models;

use App\Models\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class WhatsAppAccount extends Model
{
    use HasFactory, BelongsToTenant;

    protected $table = 'whatsapp_accounts';

    protected $fillable = [
        'tenant_id',
        'phone_number_id',
        'whatsapp_business_account_id',
        'display_phone_number',
        'encrypted_access_token',
        'webhook_verify_token',
        'status',
        'connected_at',
    ];

    protected $casts = [
        'connected_at' => 'datetime',
    ];
}
