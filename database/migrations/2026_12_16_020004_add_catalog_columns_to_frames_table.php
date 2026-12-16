<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('frames', function (Blueprint $table): void {
            $table->foreignId('product_id')->nullable();
            $table->string('barcode')->nullable();
            $table->string('size')->nullable();
            $table->string('color_name')->nullable();
            $table->string('lens_type')->nullable();
            $table->string('lens_color')->nullable();
            $table->string('fit_note')->nullable();
            $table->smallInteger('frame_width')->nullable();
            $table->smallInteger('lens_height')->nullable();
            $table->smallInteger('lens_width')->nullable();
            $table->smallInteger('bridge_width')->nullable();
            $table->smallInteger('temple_length')->nullable();
            $table->bigInteger('selling_price')->nullable();
            $table->bigInteger('discount_price')->nullable();
            $table->bigInteger('cost')->nullable();
            $table->boolean('available')->default(true);

            $table->foreign('product_id', 'frames_product_id_foreign')
                ->references('id')->on('products')->restrictOnDelete();
            $table->index(['product_id', 'active'], 'frames_product_id_active_index');
            $table->unique('barcode', 'frames_barcode_unique');
        });

        DB::statement(<<<'SQL'
            ALTER TABLE frames ADD CONSTRAINT price_bounds CHECK (
                cost >= 0 AND selling_price >= 0
                AND (discount_price IS NULL OR (discount_price > 0 AND discount_price < selling_price))
            )
            SQL);
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE frames DROP CONSTRAINT price_bounds');

        Schema::table('frames', function (Blueprint $table): void {
            $table->dropForeign('frames_product_id_foreign');
            $table->dropIndex('frames_product_id_active_index');
            $table->dropUnique('frames_barcode_unique');
            $table->dropColumn([
                'product_id', 'barcode', 'size', 'color_name', 'lens_type', 'lens_color', 'fit_note',
                'frame_width', 'lens_height', 'lens_width', 'bridge_width', 'temple_length',
                'selling_price', 'discount_price', 'cost', 'available',
            ]);
        });
    }
};
