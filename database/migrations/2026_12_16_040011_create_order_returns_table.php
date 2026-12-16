<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_returns', function (Blueprint $table): void {
            $table->id()->primary('order_returns_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'order_returns_order_id_fkey');
            $table->foreignId('frame_id')->constrained('frames', indexName: 'order_returns_frame_id_fkey');
            $table->foreignId('actor_id')->constrained('users', indexName: 'order_returns_actor_id_fkey');
            $table->integer('quantity');
            $table->boolean('resellable');
            $table->text('inspection');
            $table->timestamp('created_at')->precision(null);

            $table->index(['order_id', 'frame_id'], 'return_history');
        });

        DB::statement('ALTER TABLE order_returns ADD CONSTRAINT order_returns_quantity_check CHECK (quantity > 0)');
    }

    public function down(): void
    {
        Schema::dropIfExists('order_returns');
    }
};
