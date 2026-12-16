<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_items', function (Blueprint $table): void {
            $table->id()->primary('order_items_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'order_items_order_id_foreign')->cascadeOnDelete();
            $table->foreignId('frame_id')->constrained('frames', indexName: 'order_items_frame_id_foreign')->restrictOnDelete();
            $table->string('name');
            $table->string('sku');
            $table->bigInteger('price');
            $table->integer('quantity');
            $table->unique(['order_id', 'frame_id'], 'order_items_order_id_frame_id_unique');
        });

        DB::statement('ALTER TABLE order_items ADD CONSTRAINT order_items_check CHECK (price >= 0 AND quantity BETWEEN 1 AND 10)');
    }

    public function down(): void
    {
        Schema::dropIfExists('order_items');
    }
};
