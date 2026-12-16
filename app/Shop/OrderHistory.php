<?php

namespace App\Shop;

use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class OrderHistory
{
    public static function page(Request $request, ?int $branch = null): array
    {
        $staff = $branch !== null;
        $user = $request->user();
        $permissions = $staff ? Access::permissions($user, $branch) : [];
        $can = fn (string $key) => in_array($key, $permissions, true);
        $viewContact = ! $staff || $can('customers.view');
        $viewPay = ! $staff || $can('payments.view');
        $viewRefund = ! $staff || $can('refunds.view');
        $viewRx = ! $staff || $can('prescriptions.view');
        $query = $staff ? Order::where('branch_id', $branch) : Order::where('user_id', $user->id);
        $branches = $staff ? collect() : DB::table('branches')->whereIn('id', (clone $query)->select('branch_id'))->get(['id', 'name']);
        if ($branches->count() >= 2 && $request->filled('branch_id')) {
            $query->where('branch_id', $request->integer('branch_id'));
        }
        $counts = (clone $query)->selectRaw('status,count(*) as count')->groupBy('status')->pluck('count', 'status');
        $status = $request->string('status')->toString();
        $search = mb_substr(trim($request->string('q')), 0, 80);
        if ($search !== '') {
            $query->whereAny($viewContact ? ['name', 'number', 'phone'] : ['number'], 'ilike', '%'.addcslashes($search, '%_\\').'%');
        }
        switch ($status) {
            case 'payments':
                abort_unless($viewPay, 403);
                $query->whereIn('id', DB::table('payments')->select('order_id')->whereIn('status', ['submitted', 'review']));
                break;
            case 'refunds':
                abort_unless($viewRefund, 403);
                $query->whereIn('id', DB::table('refunds')->select('order_id')->whereIn('status', ['requested', 'approved', 'submitted']));
                break;
            case 'cancellations': $query->where('cancel_pending', true);
                break;
            case 'active': $query->whereIn('status', Order::OPEN);
                break;
            case 'past': $query->whereNotIn('status', Order::OPEN);
                break;
            case '':break;
            default:$query->where('status', $status);
        }
        $page = $query->with('items')->latest('id')->paginate(10)->withQueryString();
        $rows = $page->getCollection();
        $group = fn (string $table, array $fields) => DB::table($table)->whereIn('order_id', $rows->modelKeys())->orderByDesc('id')->get($fields)->groupBy('order_id');
        $payments = $group('payments', $viewPay ? ['order_id', 'id', 'status', 'provider', 'destination', 'reference', 'amount', 'payment_date', 'created_at', 'reason', 'verified_at'] : ['order_id', 'status']);
        $refunds = $group('refunds', $viewRefund ? ['order_id', 'id', 'status', 'amount', 'reason', 'decision', 'created_at', 'verified_at', 'reference'] : ['order_id', 'status']);
        $quotes = $group('order_quotes', ['order_id', 'id', 'charges', 'status', 'total', 'created_at', 'reason']);
        $reviews = $viewRx ? $group('prescription_reviews', ['order_id', 'status', 'encrypted_notes', 'created_at']) : collect();
        $events = $group('order_events', ['order_id', 'id', 'action', 'status', 'reason', 'created_at']);
        $handovers = $group('handovers', ['order_id', 'collector', 'collector_type', 'created_at']);
        $returns = $group('order_returns', ['order_id', 'frame_id', 'quantity', 'resellable', 'created_at']);
        $methods = $staff ? collect() : DB::table('payment_methods')->where('active', true)
            ->whereIn('branch_id', $rows->where('status', 'accepted')->pluck('branch_id'))
            ->get(['id', 'branch_id', 'provider', 'account', 'holder', 'instructions', DB::raw('qr_path IS NOT NULL as qr')])->groupBy('branch_id');
        $orders = [];
        foreach ($rows as $o) {
            $id = $o->id;
            $payment = $payments->get($id)?->first()?->status;
            $refund = $refunds->get($id)?->first()?->status;
            $actions = array_filter(OrderWorkflow::actions($o, $payment, $refund), function ($action) use ($staff, $can) {
                if (! $staff) {
                    return in_array($action, OrderWorkflow::CUSTOMER, true);
                }
                $key = OrderWorkflow::STAFF[$action] ?? null;

                return $key && $can($key) && $can(explode('.', $key)[0].'.view');
            });
            $history = $events->get($id, collect())->filter(function ($e) use ($viewPay, $viewRefund) {
                if (! $viewPay && (str_contains($e->action, 'payment') || $e->action === 'pay')) {
                    return false;
                }
                if (! $viewRefund && str_contains($e->action, 'refund')) {
                    return false;
                }

                return true;
            })->map(function ($event) {
                $event->action = OrderWorkflow::description($event->action);

                return $event;
            })->values();
            $details = $o->toArray();
            if (! $viewContact) {
                unset($details['name'],$details['phone'],$details['address'],$details['user_id']);
            }
            if (! $viewPay && ! $viewRefund) {
                unset($details['paid']);
            }
            if (! $viewRefund) {
                unset($details['refunded']);
            }
            $orders[] = $details + [
                'actions' => array_values($actions), 'events' => $history, 'handover' => $viewContact ? $handovers->get($id)?->first() : null, 'returns' => $returns->get($id, []),
                'payments' => $viewPay ? $payments->get($id, collect())->map(function ($p) {
                    $p->destination = json_decode($p->destination);

                    return $p;
                }) : [],
                'refunds' => $viewRefund ? $refunds->get($id, []) : [],
                'reviews' => $reviews->get($id, collect())->map(fn ($v) => ['status' => $v->status, 'created_at' => $v->created_at, 'notes' => $v->encrypted_notes ? Crypt::decryptString($v->encrypted_notes) : null]),
                'quotes' => $quotes->get($id, collect())->map(function ($q) {
                    $q->charges = json_decode($q->charges);

                    return $q;
                }),
                'methods' => in_array('pay', $actions) ? $methods->get($o->branch_id, []) : [],
                'pickup_code' => ! $staff && ! $o->cancel_pending && $o->status === 'ready' ? $o->pickup_secret : null,
                'payment_state' => match (true) {
                    ! $viewPay && ! $viewRefund => null,
                    $viewRefund && $o->refunded > 0 => $o->refunded === $o->paid ? 'Refunded' : 'Partially refunded',
                    $o->paid === $o->total => 'Verified',
                    ! $viewPay => null,
                    $payment === 'review' => 'Under review',
                    $payment === 'submitted' => 'Proof submitted',
                    $o->status === 'accepted' => 'Awaiting payment',
                    default => null,
                },
            ];
        }

        return [
            'orders' => $orders, 'staff' => $staff, 'historyBranches' => $branches->count() >= 2 ? $branches : [],
            'counts' => $counts, 'status' => $status, 'search' => $search, 'filterBranch' => $request->integer('branch_id'),
            'previous' => $page->previousPageUrl(), 'next' => $page->nextPageUrl(),
        ];
    }
}
