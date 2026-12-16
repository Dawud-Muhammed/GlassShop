<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('prescription_reviews', function (Blueprint $table): void {
            $table->id()->primary('prescription_reviews_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'prescription_reviews_order_id_fkey');
            $table->foreignId('actor_id')->constrained('users', indexName: 'prescription_reviews_actor_id_fkey');
            $table->text('status');
            $table->text('encrypted_notes')->nullable();
            $table->text('document_path')->nullable();
            $table->timestamp('created_at')->precision(null);

            $table->index(['order_id', 'id'], 'rx_history');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('prescription_reviews');
    }
};
