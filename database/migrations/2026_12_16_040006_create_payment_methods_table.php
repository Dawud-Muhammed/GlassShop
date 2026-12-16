<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_methods', function (Blueprint $table): void {
            $table->id()->primary('payment_methods_pkey');
            $table->foreignId('branch_id')->constrained('branches', indexName: 'payment_methods_branch_id_fkey');
            $table->text('provider');
            $table->text('holder');
            $table->text('account');
            $table->text('instructions');
            $table->text('qr_path')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamp('created_at')->precision(null);

            $table->index(['branch_id', 'active'], 'active_methods');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_methods');
    }
};
