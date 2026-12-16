<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_movements', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('branch_id');
            $table->foreignId('frame_id');
            $table->text('type');
            $table->integer('quantity');
            $table->integer('physical');
            $table->integer('reserved');
            $table->integer('unavailable');
            $table->text('reason');
            $table->text('reference');
            $table->text('operation')->unique('stock_movements_operation_key');
            $table->foreignId('supplier_id')->nullable()->constrained('suppliers', indexName: 'stock_movements_supplier_id_fkey');
            $table->foreignId('correction_id')->nullable();
            $table->foreignId('actor_id')->nullable()->constrained('users', indexName: 'stock_movements_actor_id_fkey');
            $table->timestamp('created_at')->precision(null);

            $table->primary('id', 'stock_movements_pkey');
            $table->foreign('correction_id', 'stock_movements_correction_id_fkey')->references('id')->on('stock_movements');
            $table->foreign(['branch_id', 'frame_id'], 'stock_movements_branch_id_frame_id_fkey')
                ->references(['branch_id', 'frame_id'])->on('stock_levels');
            $table->index(['branch_id', 'frame_id', 'id'], 'stock_history');
            $table->index(['branch_id', 'created_at'], 'stock_period');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_movements');
    }
};
