<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! app()->environment('demo') || ! Schema::hasTable('demo_install')
            || ! DB::table('demo_install')->where('app', 'GlassShop')->exists()) {
            return;
        }

        // Restore the default notification preferences only for untouched demo content.
        $original = [
            'promotion' => 'Demo shop · Try the collection with fictional details only.',
            'footer' => 'This demo does not accept real payments or ship orders.',
            'policies' => 'Use fictional details and sample files only. Never send money.',
            'communications' => ['customer_email' => false, 'staff_email' => false],
        ];
        DB::table('shop_settings')->where('id', 1)
            ->whereRaw('content = ?::jsonb', [json_encode($original, JSON_THROW_ON_ERROR)])
            ->update(['content' => DB::raw("content - 'communications'")]);
    }

    public function down(): void
    {
        // Never overwrite notification preferences after the upgrade.
    }
};
