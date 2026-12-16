<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // The original shop had already deducted open orders from frames.stock.
        // Add those units back to physical stock, then hold them exactly once.
        $openLines = DB::table('order_items as i')
            ->join('orders as o', 'o.id', '=', 'i.order_id')
            ->whereIn('o.status', ['placed', 'ready']);

        $holds = (clone $openLines)->selectRaw('i.frame_id, SUM(i.quantity) AS quantity')->groupBy('i.frame_id');
        $branch = DB::table('branches')->min('id');

        DB::table('stock_levels')->insertUsing(
            ['branch_id', 'frame_id', 'physical', 'reserved'],
            DB::table('frames as f')
                ->whereNotIn('f.id', $this->seededFrames())
                ->leftJoinSub($holds, 'held', 'held.frame_id', '=', 'f.id')
                ->selectRaw('?, f.id, f.stock + COALESCE(held.quantity, 0), COALESCE(held.quantity, 0)', [$branch])
        );

        $columns = ['branch_id', 'frame_id', 'type', 'quantity', 'physical', 'reserved', 'unavailable',
            'reason', 'reference', 'operation', 'created_at'];

        DB::table('stock_movements')->insertUsing(
            $columns,
            DB::table('stock_levels')->whereNotIn('frame_id', $this->seededFrames())->selectRaw(<<<'SQL'
                branch_id, frame_id, 'opening', physical, physical, 0, 0,
                'Legacy stock before open holds', 'Migration', 'opening:' || frame_id, LOCALTIMESTAMP
                SQL)
        );

        DB::table('stock_movements')->insertUsing(
            [...$columns, 'actor_id'],
            $openLines->selectRaw(<<<'SQL'
                o.branch_id, i.frame_id, 'reserve', i.quantity, 0, i.quantity, 0,
                'Existing reservation', o.number, 'order:' || o.id || ':reserve:' || i.frame_id,
                COALESCE(o.created_at, LOCALTIMESTAMP), o.user_id
                SQL)
        );
    }

    public function down(): void
    {
        // A later adjustment or transfer cannot be represented by legacy frame counts.
        $imported = DB::table('stock_movements')
            ->where(['type' => 'opening', 'reference' => 'Migration', 'reason' => 'Legacy stock before open holds'])
            ->orWhere(['type' => 'reserve', 'reason' => 'Existing reservation']);

        if (DB::table('stock_movements')->count() !== $imported->count() + $this->seededFrames()->count()
            || DB::table('stock_levels')->where('threshold', '<>', 3)->exists()
            || DB::table('transfers')->exists()) {
            throw new LogicException('Cannot undo the stock import after inventory activity. Restore a backup instead.');
        }

        $imported->delete();
        DB::table('stock_levels')
            ->where('branch_id', DB::table('branches')->min('id'))
            ->whereNotIn('frame_id', $this->seededFrames())
            ->delete();
    }

    // DatabaseSeeder creates these openings after migration. They already have
    // a balance and must survive rolling this data step back and forward.
    private function seededFrames(): Builder
    {
        return DB::table('stock_movements')->select('frame_id')
            ->where('type', 'opening')->where('reason', 'Initial stock');
    }
};
