<?php

namespace App\Shop;

use App\Models\Frame;
use App\Models\Order;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use LogicException;

final class Inventory
{
    public static function opening(Frame $frame): void
    {
        if ($frame->stock > 0) {
            $branch = DB::table('branches')->where('active', true)->min('id');
            DB::transaction(fn () => self::move($branch, $frame->id, 'opening', $frame->stock, 'Initial stock',
                $frame->sku, "opening:$frame->id"));
        }
    }

    public static function order(Order $order, string $event): void
    {
        if (! in_array($event, ['reserve', 'release', 'sale'], true)) {
            throw new LogicException('Invalid order movement');
        }
        foreach ($order->items()->orderBy('frame_id')->get() as $item) {
            self::move($order->branch_id, $item->frame_id, $event, $item->quantity,
                "Order $event", $order->number, "order:$order->id:$event:$item->frame_id");
        }
    }

    public static function returned(Order $order, int $frameId, int $quantity, bool $resellable, string $reference): void
    {
        self::move($order->branch_id, $frameId, $resellable ? 'return' : 'quarantine', $quantity,
            $resellable ? 'Inspected and cleared for sale' : 'Inspection failed', $order->number,
            "return:$order->id:$frameId:$reference");
    }

    // Keep the storefront mirror limited to branches that accept new checkouts.
    // The caller must hold the frame lock when computing this cross-branch sum.
    private static function refreshAvailability(int $frame): void
    {
        $total = DB::table('stock_levels as s')->join('branches as b', 'b.id', 's.branch_id')
            ->where('s.frame_id', $frame)->where('b.pickup', true)->where('b.active', true)->sum('s.available');
        DB::table('frames')->where('id', $frame)->update(['stock' => $total]);
    }

    public static function pickupChanged(int $branch): void
    {
        $frames = DB::table('stock_levels')->where('branch_id', $branch)->where('available', '>', 0)->select('frame_id');
        foreach (DB::table('frames')->whereIn('id', $frames)->orderBy('id')->lockForUpdate()->pluck('id') as $frame) {
            self::refreshAvailability($frame);
        }
    }

    public static function reject(string $message): never
    {
        throw ValidationException::withMessages(['stock' => $message]);
    }

    /** Lock the SKU before any balance. Both the ledger and the storefront total change in the caller's transaction. */
    public static function move(int $branch, int $frame, string $type, int $quantity, string $reason, string $reference, string $operation,
        ?int $supplier = null, ?int $correction = null, ?int $expected = null): void
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Stock changes require a transaction.');
        }
        if (! DB::table('branches')->where('id', $branch)->where('active', true)->sharedLock()->first()) {
            self::reject('Choose an active branch.');
        }
        $sku = DB::table('frames')->where('id', $frame)->lockForUpdate()->firstOrFail(['sku', 'name']);
        $key = ['branch_id' => $branch, 'frame_id' => $frame];
        DB::table('stock_levels')->insertOrIgnore($key);
        $level = DB::table('stock_levels')->where($key);
        $stock = $level->lockForUpdate()->firstOrFail();
        if ($prior = DB::table('stock_movements')->where('operation', $operation)->first()) {
            if ($prior->branch_id !== $branch || $prior->frame_id !== $frame || $prior->type !== $type || $prior->quantity !== $quantity) {
                self::reject('That operation was already used. Refresh and try again.');
            }

            return;
        }
        if ($type === 'count' && $expected !== $stock->physical) {
            self::reject('Stock changed during this count. Refresh and count again.');
        }
        if ($quantity < 0 && ! in_array($type, ['adjust', 'correction'], true)) {
            self::reject('Enter a positive quantity.');
        }
        [$physical,$reserved,$unavailable] = match ($type) {
            'opening','receive','adjust','correction','return','arrival','recovery' => [$quantity, 0, 0],
            'quarantine' => [$quantity, 0, $quantity],
            'damage' => [0, 0, $quantity],
            'restore' => [0, 0, -$quantity],
            'discard' => [-$quantity, 0, -$quantity],
            'loss' => [-$quantity, 0, 0],
            'count' => [$quantity - $stock->physical, 0, 0],
            'reserve','hold' => [0, $quantity, 0],
            'release','unhold' => [0, -$quantity, 0],
            'sale','dispatch' => [-$quantity, -$quantity, 0],
            'threshold','shortage' => [0, 0, 0],
        };
        $changes = ['physical' => $stock->physical + $physical, 'reserved' => $stock->reserved + $reserved,
            'unavailable' => $stock->unavailable + $unavailable, 'threshold' => $type === 'threshold' ? $quantity : $stock->threshold];
        $available = $changes['physical'] - $changes['reserved'] - $changes['unavailable'];
        if (min($changes) < 0 || $available < 0 || $changes['physical'] > 1000000) {
            self::reject("$sku->sku has $stock->available available and $stock->unavailable unavailable in this branch. Check the quantity.");
        }
        $level->update($changes);
        $id = DB::table('stock_movements')->insertGetId($key + compact('type', 'quantity', 'physical', 'reserved', 'unavailable', 'reason', 'reference', 'operation') + [
            'supplier_id' => $supplier, 'correction_id' => $correction, 'actor_id' => auth()->id(), 'created_at' => now(),
        ]);
        self::refreshAvailability($frame);
        Activity::record("inventory.$type", $branch, "Movement #$id · $sku->sku", (array) $stock, $changes);
        if ($available <= $changes['threshold'] && ($stock->available > $stock->threshold || $type === 'threshold' || $type === 'opening')) {
            Activity::staff($branch,'inventory.view',"$sku->sku is low on stock. $available available.",'/admin/inventory?filter=low');
        }
    }
}
