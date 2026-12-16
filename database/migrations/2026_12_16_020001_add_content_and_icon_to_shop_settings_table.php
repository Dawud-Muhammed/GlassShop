<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shop_settings', function (Blueprint $table): void {
            $table->jsonb('content')->default('{}');
            $table->string('icon_hash', 64)->nullable();
            $table->string('icon_mime', 32)->nullable();
            $table->text('icon_base64')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('shop_settings', function (Blueprint $table): void {
            $table->dropColumn(['content', 'icon_hash', 'icon_mime', 'icon_base64']);
        });
    }
};
