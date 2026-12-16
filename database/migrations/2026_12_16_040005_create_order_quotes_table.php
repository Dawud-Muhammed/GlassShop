<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_quotes', function (Blueprint $table): void {
            $table->id()->primary('order_quotes_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'order_quotes_order_id_fkey');
            $table->jsonb('charges');
            $table->bigInteger('total');
            $table->text('status');
            $table->foreignId('actor_id')->nullable()->constrained('users', indexName: 'order_quotes_actor_id_fkey');
            $table->text('reason')->nullable();
            $table->timestamp('decided_at')->precision(null)->nullable();
            $table->timestamp('created_at')->precision(null);

            $table->index(['order_id', 'id'], 'quote_history');
        });

        DB::statement('ALTER TABLE order_quotes ADD CONSTRAINT order_quotes_total_check CHECK (total >= 0)');
    }

    public function down(): void
    {
        Schema::dropIfExists('order_quotes');
    }
};
