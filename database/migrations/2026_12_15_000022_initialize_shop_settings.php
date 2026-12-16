<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('shop_settings')->insertOrIgnore(['id' => 1, 'name' => 'GlassShop']);
    }

    public function down(): void
    {
        // Keep any branding the shop has customized since installation.
        DB::table('shop_settings')
            ->where('id', 1)
            ->where('name', 'GlassShop')
            ->whereNull('logo_hash')
            ->whereNull('logo_mime')
            ->whereNull('logo_base64')
            ->delete();
    }
};
