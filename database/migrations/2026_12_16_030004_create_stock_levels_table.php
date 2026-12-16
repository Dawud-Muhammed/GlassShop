<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_levels', function (Blueprint $table): void {
            $table->foreignId('branch_id')->constrained('branches', indexName: 'stock_levels_branch_id_fkey');
            $table->foreignId('frame_id')->constrained('frames', indexName: 'stock_levels_frame_id_fkey');
            $table->integer('physical')->default(0);
            $table->integer('reserved')->default(0);
            $table->integer('unavailable')->default(0);
            $table->integer('threshold')->default(3);
            $table->integer('available')->nullable()->storedAs('physical - reserved - unavailable');

            $table->primary(['branch_id', 'frame_id'], 'stock_levels_pkey');
            $table->index('frame_id', 'stock_variant');
        });

        DB::statement(<<<'SQL'
            ALTER TABLE stock_levels ADD CONSTRAINT stock_levels_check CHECK (
                reserved >= 0 AND unavailable >= 0
                AND physical >= reserved + unavailable AND threshold >= 0
            )
            SQL);
        DB::statement('CREATE INDEX stock_low ON stock_levels (branch_id) WHERE available <= threshold');
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_levels');
    }
};
