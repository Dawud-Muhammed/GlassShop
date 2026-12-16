<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_events', function (Blueprint $table): void {
            $table->id()->primary('order_events_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'order_events_order_id_fkey');
            $table->foreignId('actor_id')->nullable()->constrained('users', indexName: 'order_events_actor_id_fkey');
            $table->text('action');
            $table->text('status');
            $table->text('reason')->nullable();
            $table->timestamp('created_at')->precision(null);

            $table->index(['order_id', 'id'], 'order_events_history');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_events');
    }
};
