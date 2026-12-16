<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shop_settings', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary('shop_settings_pkey');
            $table->string('name', 40);
            $table->string('logo_hash', 64)->nullable();
            $table->string('logo_mime', 32)->nullable();
            $table->text('logo_base64')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shop_settings');
    }
};
