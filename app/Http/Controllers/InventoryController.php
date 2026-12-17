<?php

namespace App\Http\Controllers;

use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Inventory;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;

class InventoryController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $branch = Access::active($user);
        abort_unless($branch && Access::allows($user, 'inventory.view', $branch), 403);
        $request->validate(['q' => 'nullable|string|max:80', 'filter' => 'nullable|in:low,reserved,available,archived,all']);
        $q = trim((string) $request->query('q'));
        $filter = $request->query('filter', 'all');
        $rows = DB::table('frames as f')->leftJoin('stock_levels as l', fn ($j) => $j
            ->on('l.frame_id', 'f.id')->where('l.branch_id', $branch))
            ->selectRaw('f.id, f.sku, f.name, f.finish, f.active, coalesce(l.physical,0) physical, coalesce(l.reserved,0) reserved, coalesce(l.unavailable,0) unavailable, coalesce(l.available,0) available, coalesce(l.threshold,3) threshold')
            ->when($q !== '', fn ($r) => $r->whereAny(['f.name', 'f.sku', 'f.finish', 'f.barcode'], 'ilike', '%'.addcslashes($q, '%_\\').'%'));
        match ($filter) {
            'low' => $rows->where('f.active', true)->whereRaw('coalesce(l.available,0)<=coalesce(l.threshold,3)'),
            'reserved','available' => $rows->where('l.'.$filter, '>', 0),
            'archived' => $rows->where('f.active', false),
            default => null
        };
        $edit = Access::allows($user, 'inventory.adjust', $branch);
        $transfer = Access::allows($user, 'transfers.view', $branch);

        return Inertia::render('Inventory', compact('q', 'filter') + [
            'records' => $rows->orderBy('f.name')->orderBy('f.id')->paginate(15)->withQueryString(),
            'movements' => DB::table('stock_movements as m')->join('frames as f', 'f.id', 'm.frame_id')
                ->leftJoin('users as u', 'u.id', 'm.actor_id')->leftJoin('suppliers as s', 's.id', 'm.supplier_id')
                ->where('m.branch_id', $branch)->when($q !== '', fn ($r) => $r->whereAny(['f.sku', 'f.name', 'm.reference'], 'ilike', '%'.$q.'%'))
                ->select('m.id', 'm.created_at', 'm.frame_id', 'f.sku', 'm.type', 'm.quantity', 'm.physical', 'm.unavailable', 'm.reserved', 'm.reason', 'm.reference', 'm.correction_id', DB::raw("CASE WHEN u.role='customer' THEN 'Customer' ELSE u.name END AS actor"), 's.name as supplier')
                ->orderByDesc('m.id')->paginate(12, ['*'], 'history')->withQueryString(),
            'suppliers' => $edit ? DB::table('suppliers')->where('branch_id', $branch)->orderBy('name')->get() : [],
            'destinations' => $transfer && Access::allows($user, 'transfers.request', $branch) && Access::allows($user, 'inventory.transfer', $branch)
                ? DB::table('branches')->where('active', true)->where('id', '<>', $branch)->get(['id', 'name']) : [],
            'transfers' => $transfer ? DB::table('transfers as t')->join('frames as f', 'f.id', 't.frame_id')
                ->join('branches as a', 'a.id', 't.source_id')->join('branches as b', 'b.id', 't.destination_id')
                ->where(fn ($q) => $q->where('t.source_id', $branch)->orWhere('t.destination_id', $branch))
                ->select('t.id', 't.source_id', 't.destination_id', 't.quantity', 't.received', 't.status', 't.reason', 't.resolution', 'a.name as source', 'b.name as destination', 'f.sku')
                ->orderByDesc('t.id')->paginate(12, ['*'], 'transfers')->withQueryString() : null,
        ]);
    }

    public function adjust(Request $request)
    {
        $branch = Access::requireBranch($request, 'inventory.adjust');
        Access::requireBranch($request, 'inventory.view');
        $data = $request->validate([
            'frame_id' => 'required|integer|exists:frames,id', 'token' => 'required|uuid',
            'type' => 'required|in:receive,adjust,damage,restore,discard,loss,count,threshold,correction',
            'quantity' => 'required|integer|between:-1000000,1000000',
            'expected' => 'required_if:type,count|nullable|integer|min:0',
            'reason' => 'required|string|max:300', 'reference' => 'required|string|max:100',
            'supplier_id' => ['nullable', 'integer', Rule::exists('suppliers', 'id')->where('branch_id', $branch)],
            'correction_id' => ['required_if:type,correction', 'nullable', 'integer', Rule::exists('stock_movements', 'id')
                ->where('branch_id', $branch)->where('frame_id', $request->integer('frame_id'))],
        ]);
        if (! $data['quantity'] && ! in_array($data['type'], ['count', 'threshold'])) {
            Inventory::reject('Quantity cannot be zero.');
        }
        DB::transaction(fn () => Inventory::move($branch, $data['frame_id'], $data['type'], $data['quantity'], $data['reason'], $data['reference'],
            'manual:'.$branch.':'.$data['frame_id'].':'.$data['token'], $data['supplier_id'] ?? null,
            $data['type'] === 'correction' ? $data['correction_id'] : null, $data['expected'] ?? null), 3);

        return back()->with('success', 'Stock recorded.');
    }

    public function supplier(Request $request)
    {
        $branch = Access::requireBranch($request, 'inventory.adjust');
        Access::requireBranch($request, 'inventory.view');
        $data = $request->validate(['name' => 'required|string|max:120', 'contact' => 'nullable|string|max:120']);
        DB::transaction(function () use ($branch, $data) {
            if (DB::table('suppliers')->insertOrIgnore(['branch_id' => $branch] + $data)) {
                Activity::record('inventory.supplier', $branch, $data['name']);
            }
        });

        return back()->with('success', 'Supplier added.');
    }

    public function requestTransfer(Request $request)
    {
        $branch = Access::requireBranch($request, 'transfers.request');
        Access::requireBranch($request, 'inventory.transfer');
        Access::requireBranch($request, 'inventory.view');
        Access::requireBranch($request, 'transfers.view');
        $data = $request->validate([
            'destination_id' => 'required|integer|different:branch_id', 'frame_id' => 'required|integer|exists:frames,id',
            'quantity' => 'required|integer|between:1,1000000', 'reason' => 'required|string|max:300', 'token' => 'required|uuid',
        ]);
        DB::transaction(function () use ($request, $branch, $data) {
            abort_unless(DB::table('branches')->whereIn('id', [$branch, $data['destination_id']])->where('active', true)->orderBy('id')->sharedLock()->get()->count() === 2, 403);
            if (! DB::table('transfers')->insertOrIgnore($data + ['source_id' => $branch, 'actor_id' => $request->user()->id,
                'status' => 'requested', 'created_at' => now(), 'updated_at' => now()])) {
                $original = DB::table('transfers')->where('token', $data['token'])->firstOrFail();
                if ($original->source_id !== $branch || $original->destination_id !== (int) $data['destination_id'] || $original->frame_id !== (int) $data['frame_id'] || $original->quantity !== (int) $data['quantity']) {
                    Inventory::reject('The original request had different transfer details. Review the transfer before retrying.');
                }

                return;
            }
            $transfer = DB::table('transfers')->where('token', $data['token'])->first();
            $this->announce($transfer, 'requested', $branch);
        });

        return back()->with('success', 'Transfer requested.');
    }

    private function announce(object $transfer, string $status, int $branch): void
    {
        $subject = 'Transfer #'.$transfer->id;
        Activity::record('transfers.'.$status, $branch, $subject, ['status' => $transfer->status], ['status' => $status, 'quantity' => $transfer->quantity]);
        foreach ([$transfer->source_id, $transfer->destination_id] as $id) {
            Activity::staff($id, 'transfers.view', "$subject · $status", '/admin/inventory#transfers');
        }
    }

    public function transition(Request $request, int $id)
    {
        $data = $request->validate([
            'action' => 'required|in:authorize,dispatch,receive,reject,cancel,reconcile',
            'quantity' => 'required_if:action,receive,reconcile|nullable|integer|between:0,1000000',
            'reason' => 'required_if:action,reject,cancel,reconcile|nullable|string|max:300',
        ]);
        $action = $data['action'];
        $branch = Access::requireBranch($request, "transfers.$action");
        Access::requireBranch($request, 'inventory.view');
        Access::requireBranch($request, 'transfers.view');
        DB::transaction(function () use ($id, $action, $branch, $data) {
            $incoming = in_array($action, ['receive', 'reconcile'], true);
            $query = DB::table('transfers')->where('id', $id)->where($incoming ? 'destination_id' : 'source_id', $branch);
            $t = $query->lockForUpdate()->firstOrFail();
            $count = (int) ($data['quantity'] ?? 0);
            [$from,$to,$event,$units] = match ($action) {
                'authorize' => [['requested'], 'authorized', 'hold', $t->quantity],
                'dispatch' => [['authorized'], 'dispatched', 'dispatch', $t->quantity],
                'receive' => [['dispatched'], $count === $t->quantity ? 'received' : 'short', 'arrival', $count],
                'reject','cancel' => [['requested', 'authorized'], $action === 'reject' ? 'rejected' : 'cancelled', $t->status === 'authorized' ? 'unhold' : null, $t->quantity],
                'reconcile' => [['short'], 'reconciled', 'recovery', $count],
            };
            if ($t->status === $to) {
                if ($incoming && DB::table('stock_movements')->where('operation', "transfer:$id:$event")->value('quantity') !== $count) {
                    Inventory::reject('This transfer already has a different confirmed quantity. Check its ledger before continuing.');
                }

                return;
            }
            if (! in_array($t->status, $from, true)) {
                Inventory::reject('This transfer has already changed. Refresh and check its status.');
            }
            if ($incoming && $count + ($t->received ?? 0) > $t->quantity) {
                Inventory::reject('Received quantity would exceed the dispatched amount.');
            }
            $reason = $data['reason'] ?? $t->reason;
            $move = fn ($type, $qty) => Inventory::move($branch, $t->frame_id, $type, $qty, $reason, "Transfer #$id", "transfer:$id:$type");
            if ($event) {
                $move($event, $units);
            }
            $changes = ['status' => $to, 'updated_at' => now()];
            if ($incoming) {
                $changes['received'] = $count + ($t->received ?? 0);
            }
            if (in_array($action, ['reconcile', 'reject', 'cancel'])) {
                $changes['resolution'] = $reason;
            }
            if ($action === 'reconcile' && $changes['received'] < $t->quantity) {
                $move('shortage', $t->quantity - $changes['received']);
            }
            $query->update($changes);
            $this->announce($t, $to, $branch);
        }, 3);

        return back()->with('success', 'Transfer updated.');
    }
}
