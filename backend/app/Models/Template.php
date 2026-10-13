<?php

namespace App\Models;

use App\Models\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Template extends Model
{
    use HasFactory, BelongsToTenant;

    protected $fillable = [
        'tenant_id',
        'name',
        'category',
        'language',
        'header',
        'body',
        'footer',
        'buttons',
        'meta_template_id',
        'status',
    ];

    protected $casts = [
        'header' => 'array',
        'buttons' => 'array',
    ];
}
