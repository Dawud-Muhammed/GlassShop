<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('refunds', function (Blueprint $table): void {
            $table->id()->primary('refunds_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'refunds_order_id_fkey');
            $table->text('status');
            $table->bigInteger('amount');
            $table->text('reason');
            $table->text('decision')->nullable();
            $table->foreignId('reviewer_id')->nullable()->constrained('users', indexName: 'refunds_reviewer_id_fkey');
            $table->foreignId('verifier_id')->nullable()->constrained('users', indexName: 'refunds_verifier_id_fkey');
            $table->text('reference')->nullable();
            $table->text('evidence_path')->nullable();
            $table->timestamp('created_at')->precision(null);
            $table->timestamp('reviewed_at')->precision(null)->nullable();
            $table->timestamp('verified_at')->precision(null)->nullable();

            $table->unique('reference', 'refunds_reference_key');
            $table->index(['order_id', 'id'], 'refunds_history');
            $table->index(['status', 'verified_at'], 'refund_review');
        });

        DB::statement("ALTER TABLE refunds ADD CONSTRAINT refunds_status_check CHECK (status IN ('requested', 'approved', 'submitted', 'verified', 'rejected'))");
        DB::statement('ALTER TABLE refunds ADD CONSTRAINT refunds_amount_check CHECK (amount > 0)');
        DB::statement("CREATE UNIQUE INDEX one_pending_refund ON refunds (order_id) WHERE status IN ('requested', 'approved', 'submitted')");
    }

    public function down(): void
    {
        Schema::dropIfExists('refunds');
    }
};
