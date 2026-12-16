<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table): void {
            $table->id()->primary('orders_pkey');
            $table->string('number')->unique('orders_number_unique');
            $table->uuid('checkout_token')->unique('orders_checkout_token_unique');
            $table->foreignId('user_id')->constrained('users', indexName: 'orders_user_id_foreign')->restrictOnDelete();
            $table->string('name');
            $table->string('phone');
            $table->string('status')->default('placed');
            $table->bigInteger('total');
            $table->string('prescription_path')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'id'], 'orders_user_id_id_index');
            $table->index(['status', 'updated_at'], 'orders_status_updated_at_index');
        });

        DB::statement("ALTER TABLE orders ADD CONSTRAINT orders_check CHECK (total >= 0 AND status IN ('placed','ready','collected','cancelled'))");
    }

    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
