<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('whatsapp_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('phone_number_id')->index();
            $table->string('whatsapp_business_account_id')->nullable();
            $table->string('display_phone_number')->nullable();
            $table->text('encrypted_access_token')->nullable();
            $table->string('webhook_verify_token')->nullable();
            $table->enum('status', ['connected', 'disconnected', 'pending'])->default('pending');
            $table->timestamp('connected_at')->nullable();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('whatsapp_accounts');
    }
};
