<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table): void {
            $table->text('branch_name')->nullable();
            $table->text('fulfillment')->default('pickup');
            $table->text('address')->nullable();
            $table->text('lens')->nullable();
            $table->jsonb('terms')->default('{}');
            $table->bigInteger('paid')->default(0);
            $table->bigInteger('refunded')->default(0);
            // Match the original PostgreSQL timestamp without rounding to whole seconds.
            $table->timestamp('expires_at')->precision(null)->nullable();
            $table->timestamp('completed_at')->precision(null)->nullable();
            $table->boolean('cancel_pending')->default(false);
            $table->text('rx_status')->nullable();
            $table->text('pickup_secret')->nullable();
            $table->text('quote_state')->nullable();
            $table->integer('revision')->default(0);

            $table->index(['branch_id', 'status', 'id'], 'order_branch_stage');
            $table->index(['branch_id', 'completed_at'], 'order_completion');
        });

        DB::statement("ALTER TABLE orders ADD CONSTRAINT orders_fulfillment_check CHECK (fulfillment IN ('pickup', 'delivery'))");
        DB::statement('ALTER TABLE orders ADD CONSTRAINT order_balances CHECK (total >= paid AND paid >= refunded AND refunded >= 0)');
        DB::statement("CREATE INDEX order_expiry ON orders (expires_at) WHERE status = 'accepted'");

        // The legacy check includes both status and total. The balance check
        // above keeps totals non-negative while order stages are translated.
        DB::statement('ALTER TABLE orders DROP CONSTRAINT orders_check');
    }

    public function down(): void
    {
        DB::statement("ALTER TABLE orders ADD CONSTRAINT orders_check CHECK (total >= 0 AND status IN ('placed', 'ready', 'collected', 'cancelled'))");
        DB::statement('ALTER TABLE orders DROP CONSTRAINT order_balances');
        DB::statement('ALTER TABLE orders DROP CONSTRAINT orders_fulfillment_check');

        Schema::table('orders', function (Blueprint $table): void {
            $table->dropIndex('order_expiry');
            $table->dropIndex('order_branch_stage');
            $table->dropIndex('order_completion');
            $table->dropColumn([
                'branch_name', 'fulfillment', 'address', 'lens', 'terms', 'paid', 'refunded',
                'expires_at', 'completed_at', 'cancel_pending', 'rx_status', 'pickup_secret',
                'quote_state', 'revision',
            ]);
        });
    }
};
