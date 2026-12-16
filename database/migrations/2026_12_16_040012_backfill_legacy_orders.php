<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // Save the original stage before translating it. Open orders already
        // have a reservation from the inventory migration.
        DB::table('order_events')->insertUsing(
            ['order_id', 'action', 'status', 'created_at'],
            DB::table('orders')->selectRaw("id, 'Imported reservation', status, COALESCE(updated_at, created_at, LOCALTIMESTAMP)"),
        );

        DB::table('orders as o')
            ->join('branches as b', 'b.id', '=', 'o.branch_id')
            ->updateFrom([
                'branch_name' => DB::raw('b.name'),
                'rx_status' => DB::raw("CASE WHEN o.prescription_path IS NOT NULL THEN 'submitted' END"),
                'completed_at' => DB::raw("CASE WHEN o.status = 'collected' THEN o.updated_at END"),
                'paid' => DB::raw("CASE WHEN o.status = 'collected' THEN o.total ELSE 0 END"),
                'status' => DB::raw(<<<'SQL'
                    CASE o.status
                        WHEN 'placed' THEN 'requested'
                        WHEN 'ready' THEN 'accepted'
                        WHEN 'collected' THEN 'completed'
                        ELSE o.status
                    END
                    SQL),
            ]);

        DB::table('order_quotes')->insertUsing(
            ['order_id', 'charges', 'total', 'status', 'created_at'],
            DB::table('orders')->selectRaw("id, '[]'::jsonb, total, 'accepted', COALESCE(created_at, updated_at, LOCALTIMESTAMP)"),
        );
    }

    public function down(): void
    {
        DB::table('orders as o')
            ->join('order_events as e', 'e.order_id', '=', 'o.id')
            ->where('e.action', 'Imported reservation')
            ->where('o.revision', 0)
            ->updateFrom([
                'status' => DB::raw('e.status'),
                'branch_name' => null,
                'rx_status' => null,
                'completed_at' => null,
                'paid' => 0,
            ]);

        DB::table('order_quotes')
            ->whereNull('actor_id')
            ->where('status', 'accepted')
            ->whereIn('order_id', DB::table('order_events')->select('order_id')->where('action', 'Imported reservation'))
            ->delete();

        DB::table('order_events')->where('action', 'Imported reservation')->delete();
    }
};
