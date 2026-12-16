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
            $table->string('status')->default('requested')->change();
        });

        DB::statement(<<<'SQL'
            ALTER TABLE orders ADD CONSTRAINT order_stage CHECK (
                status IN ('requested', 'accepted', 'confirmed', 'preparing', 'ready',
                           'completed', 'cancelled', 'expired', 'rejected')
            )
            SQL);
    }

    public function down(): void
    {
        // Check before removing any constraint or table. Only untouched
        // imports have a lossless representation in the original workflow.
        $this->assertLegacyData();

        DB::statement('ALTER TABLE orders DROP CONSTRAINT order_stage');

        Schema::table('orders', function (Blueprint $table): void {
            $table->string('status')->default('placed')->change();
        });
    }

    private function assertLegacyData(): void
    {
        foreach (['payment_methods', 'payments', 'refunds', 'prescription_reviews', 'handovers', 'order_returns'] as $table) {
            if (DB::table($table)->exists()) {
                throw new LogicException("Cannot roll back order workflow while {$table} contains records.");
            }
        }

        $changed = DB::table('orders as o')
            ->leftJoin('order_events as e', 'e.order_id', '=', 'o.id')
            ->leftJoin('order_quotes as q', 'q.order_id', '=', 'o.id')
            ->whereNull('e.id')
            ->orWhereNull('q.id')
            ->orWhere('e.action', '!=', 'Imported reservation')
            ->orWhereNotNull('q.actor_id')
            ->orWhere('q.status', '!=', 'accepted')
            ->orWhereColumn('q.total', '!=', 'o.total')
            ->orWhere('o.revision', '!=', 0)
            ->orWhere('o.refunded', '!=', 0)
            ->orWhereRaw("o.paid <> CASE WHEN e.status = 'collected' THEN o.total ELSE 0 END")
            ->orWhereRaw(<<<'SQL'
                (e.status, o.status) NOT IN (
                    ('placed', 'requested'), ('ready', 'accepted'),
                    ('collected', 'completed'), ('cancelled', 'cancelled')
                )
                SQL)
            ->exists();

        if ($changed || DB::table('branches')->where('payment_hours', '!=', 48)->exists()
            || DB::table('order_items')->where('variant', '!=', '{}')->exists()) {
            throw new LogicException('Cannot roll back order workflow after new orders, decisions or settings changes.');
        }
    }
};
