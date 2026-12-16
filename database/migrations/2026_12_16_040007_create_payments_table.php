<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table): void {
            $table->id()->primary('payments_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'payments_order_id_fkey');
            $table->foreignId('method_id')->constrained('payment_methods', indexName: 'payments_method_id_fkey');
            $table->text('provider');
            $table->text('account');
            $table->jsonb('destination');
            $table->text('reference');
            $table->date('payment_date');
            $table->bigInteger('amount');
            $table->text('evidence_path');
            $table->text('status');
            $table->foreignId('reviewer_id')->nullable()->constrained('users', indexName: 'payments_reviewer_id_fkey');
            $table->text('reason')->nullable();
            $table->timestamp('created_at')->precision(null);
            $table->timestamp('reviewed_at')->precision(null)->nullable();
            $table->timestamp('verified_at')->precision(null)->nullable();

            $table->index(['order_id', 'id'], 'payments_history');
            $table->index(['status', 'verified_at'], 'payment_review');
        });

        DB::statement('ALTER TABLE payments ADD CONSTRAINT payments_amount_check CHECK (amount > 0)');
        DB::statement("ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('submitted', 'review', 'verified', 'rejected'))");
        DB::statement("CREATE UNIQUE INDEX one_pending_payment ON payments (order_id) WHERE status IN ('submitted', 'review')");
        DB::statement("CREATE UNIQUE INDEX one_verified_transfer ON payments (provider, account, reference) WHERE status = 'verified'");
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};
