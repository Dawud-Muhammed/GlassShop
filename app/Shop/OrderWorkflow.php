<?php

namespace App\Shop;

use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OrderWorkflow
{
    public const STAFF = [
        'document_note' => 'payments.manage',
        'accept' => 'orders.accept', 'reject' => 'orders.reject', 'quote' => 'orders.quote',
        'approve_cancel' => 'orders.cancel', 'deny_cancel' => 'orders.cancel',
        'resolve_transfer' => 'payments.verify', 'late_payment' => 'payments.verify', 'review_payment' => 'payments.verify', 'verify_payment' => 'payments.verify', 'reject_payment' => 'payments.reject',
        'prepare' => 'orders.prepare', 'mark_ready' => 'orders.mark_ready', 'complete' => 'orders.complete',
        'review_prescription' => 'prescriptions.review',
        'approve_refund' => 'refunds.review', 'reject_refund' => 'refunds.review', 'send_refund' => 'refunds.review',
        'verify_refund' => 'refunds.verify', 'receive_return' => 'orders.return',
    ];

    public const CUSTOMER = ['agree', 'correction', 'decline', 'pay', 'report_transfer', 'request_cancel', 'request_refund', 'upload_prescription'];

    public const REASONS = ['document_note', 'reject', 'correction', 'decline', 'request_cancel', 'approve_cancel', 'deny_cancel', 'request_refund', 'approve_refund', 'reject_refund', 'reject_payment', 'resolve_transfer'];

    public static function actions(Order $o, ?string $payment, ?string $refund, bool $issue = false): array
    {
        $actions = [];
        $open = in_array($o->status, Order::OPEN, true);
        if ($payment === 'submitted') {
            $actions[] = 'review_payment';
        }
        if ($payment === 'review') {
            array_push($actions, 'verify_payment', 'reject_payment');
        }
        if ($issue) {
            // Retries attach the original receipt. Never request more money during an inquiry.
            return ['resolve_transfer', 'pay', 'late_payment'];
        }
        if ($o->cancel_pending) {
            return in_array($payment, ['submitted', 'review']) ? $actions : ['approve_cancel', 'deny_cancel'];
        }
        if ($o->quote_state !== 'pending' && in_array($o->status, ['requested', 'accepted', 'confirmed', 'preparing'])) {
            if ($o->rx_status === 'correction') {
                $actions[] = 'upload_prescription';
            }
            $actions[] = 'review_prescription';
        }
        $cleared = ! in_array($o->rx_status, ['submitted', 'correction', 'fitting']);
        switch ($o->status) {
            case 'requested':
                if ($o->quote_state === 'pending') {
                    array_push($actions, 'agree', 'correction', 'decline');
                } else {
                    if ($cleared && $o->quote_state !== 'correction') {
                        $actions[] = 'accept';
                    }
                    if ($cleared) {
                        $actions[] = 'quote';
                    }
                }
                $actions[] = 'reject';
                break;
            case 'accepted':
                if (! in_array($payment, ['submitted', 'review']) && $cleared) {
                    $actions[] = 'pay';
                    $actions[] = 'report_transfer';
                }
                break;
            case 'confirmed': if ($cleared) {
                $actions[] = 'prepare';
            }break;
            case 'preparing': if ($cleared) {
                $actions[] = 'mark_ready';
            }break;
            case 'ready': $actions[] = 'complete';
                break;
            case 'expired':
            case 'cancelled':
                // Funds received after release are eligible only for a refund.
                // A late transfer must never recreate stock or enable handover.
                if (in_array($payment, ['submitted', 'review'])) {
                    break;
                }
                if ($o->paid < $o->total && ! empty($o->terms['offered_methods'])
                    && ! in_array($refund, ['requested', 'approved', 'submitted'], true)) {
                    $actions[] = 'late_payment';
                }
                // fall through
            case 'completed':
                if ($o->status === 'completed') {
                    $actions[] = 'receive_return';
                }
                if ($refund === 'requested') {
                    array_push($actions, 'approve_refund', 'reject_refund');
                } elseif ($refund === 'approved') {
                    $actions[] = 'send_refund';
                } elseif ($refund === 'submitted') {
                    array_push($actions, 'verify_refund', 'reject_refund');
                } elseif ($o->paid > $o->refunded) {
                    $actions[] = 'request_refund';
                }
        }
        // Put the next fulfillment step ahead of optional optical updates.
        if ($cleared && in_array('review_prescription', $actions)) {
            $actions = array_values(array_diff($actions, ['review_prescription']));
            $actions[] = 'review_prescription';
        }
        if ($open) {
            $actions[] = 'request_cancel';
        }
        if ($o->paid || in_array($o->status, ['accepted', 'confirmed', 'preparing', 'ready', 'completed'])) {
            $actions[] = 'document_note';
        }

        return $actions;
    }

    public static function description(string $action): string
    {
        return match ($action) {
            'document_note' => 'Document correction recorded',
            'requested' => 'Order received','accept' => 'Order accepted','reject' => 'Order rejected','quote' => 'Revised quote sent',
            'agree' => 'Quote accepted','decline' => 'Quote declined','correction' => 'Quote correction requested',
            'report_transfer' => 'Transfer reported without evidence', 'resolve_transfer' => 'Transfer inquiry resolved', 'late_payment' => 'Transfer recorded for reconciliation','pay' => 'Payment proof submitted','review_payment' => 'Payment under review','verify_payment' => 'Payment verified','reject_payment' => 'Proof rejected',
            'request_cancel' => 'Cancellation requested','approve_cancel' => 'Cancellation approved','deny_cancel' => 'Cancellation declined',
            'review_prescription' => 'Optical review updated','upload_prescription' => 'Correction submitted',
            'prepare' => 'Preparation started','mark_ready' => 'Ready for collection','complete' => 'Handover recorded',
            'request_refund' => 'Refund requested','approve_refund' => 'Refund approved','reject_refund' => 'Refund declined',
            'send_refund' => 'Repayment submitted','verify_refund' => 'Repayment verified','receive_return' => 'Return inspected',
            default => Str::headline($action),
        };
    }

    public static function record(Order $o, string $action, array $before = [], ?string $reason = null): void
    {
        $actor = auth()->user();
        $o->revision++;
        $o->save();
        DB::table('order_events')->insert([
            'order_id' => $o->id, 'actor_id' => $actor?->id, 'action' => $action,
            'status' => $o->status, 'reason' => $reason, 'created_at' => now(),
        ]);
        Activity::record('orders.'.$action, $o->branch_id, $o->number, $before, $o->only(['status', 'paid', 'refunded', 'total', 'cancel_pending']));
        $message = $o->number.' · '.self::description($action).' · '.Str::headline($o->status);
        if ($actor?->role !== 'customer') {
            Activity::notify($o->user_id, $message, '/orders?q='.$o->number);
        }
        $permission = match ($action) {
            'report_transfer','late_payment','pay','review_payment' => 'payments.verify','request_refund' => 'refunds.review','send_refund' => 'refunds.verify',
            'request_cancel' => 'orders.cancel','upload_prescription' => 'prescriptions.review',
            'requested' => $o->has_prescription ? 'prescriptions.review' : 'orders.accept',
            'verify_payment' => $o->cancel_pending ? 'orders.cancel' : ($o->status === 'confirmed' ? 'orders.prepare' : 'payments.view'),
            'document_note', 'resolve_transfer', 'reject_payment' => 'payments.view','reject_refund','approve_refund','verify_refund' => 'refunds.view',
            'mark_ready' => 'orders.complete','prepare' => 'orders.mark_ready',
            default => 'orders.view',
        };
        Activity::staff($o->branch_id, $permission, $message, '/admin/orders?q='.$o->number);
    }

    public static function change(Order $o, string $action, Request $r, OrderFiles $files): void
    {
        $r->validate(['revision' => 'required|integer']);
        $payment = DB::table('payments')->where('order_id', $o->id)->latest('id')->value('status');
        $refund = DB::table('refunds')->where('order_id', $o->id)->latest('id')->value('status');
        if ($o->revision !== $r->integer('revision') || ! in_array($action, self::actions($o, $payment, $refund, OrderFinance::transferReported($o)), true)) {
            throw ValidationException::withMessages(['status' => 'The order has changed. Refresh to see the next action.']);
        }
        $before = $o->only(['status', 'paid', 'refunded', 'total', 'cancel_pending']);
        $reason = in_array($action, self::REASONS) ? $r->validate(['reason' => 'required|string|max:500'])['reason'] : null;
        switch ($action) {
            case 'document_note':
                // An attributed, dated event is an addendum. It never rewrites the document or the ledger.
                abort_unless($r->user()->role === 'owner', 403);
                break;
            case 'accept':
                self::accept($o);
                break;
            case 'quote':
                $r->validate([
                    'charges' => 'required|array|min:1|max:12',
                    'charges.*.label' => 'required|string|max:80',
                    'charges.*.amount' => 'required|integer|between:-99999999,99999999',
                ]);
                $charges = collect($r->charges)->map(fn ($c) => ['label' => $c['label'], 'amount' => (int) $c['amount']])->all();
                ['total' => $total, 'charges' => $charges] = OrderPricing::quote(
                    $o->items->sum(fn ($i) => $i->quantity * $i->price),
                    $o->terms, $o->terms['lens'] ?? null, $o->fulfillment === 'delivery', $charges,
                );
                DB::table('order_quotes')->insert([
                    'order_id' => $o->id, 'charges' => json_encode($charges), 'total' => $total,
                    'status' => 'pending', 'actor_id' => $r->user()->id, 'created_at' => now(),
                ]);
                $o->quote_state = 'pending';
                break;
            case 'agree':
            case 'correction':
            case 'decline':
                $quote = DB::table('order_quotes')->where(['order_id' => $o->id, 'status' => 'pending']);
                $o->quote_state = ['agree' => 'accepted', 'correction' => 'correction', 'decline' => 'declined'][$action];
                if ($action === 'agree') {
                    $o->total = $quote->firstOrFail()->total;
                    self::accept($o);
                }
                $quote->update(['status' => $o->quote_state, 'decided_at' => now(), 'reason' => $reason]);
                if ($action === 'decline') {
                    self::release($o, 'cancelled');
                }
                break;
            case 'reject':
                self::release($o, 'rejected');
                break;
            case 'request_cancel':
                $o->cancel_pending = true;
                break;
            case 'approve_cancel':
                self::release($o, 'cancelled');
                break;
            case 'deny_cancel':
                $o->cancel_pending = false;
                if ($o->status === 'accepted') {
                    OrderFinance::due($o);
                }
                break;
            case 'report_transfer':
                $o->expires_at = null;
                break;
            case 'resolve_transfer':
                $r->validate(['resolved' => 'accepted']);
                OrderFinance::due($o);
                break;
            case 'late_payment':
            case 'pay':
                OrderFinance::submit($o, $r, $files, $action === 'late_payment');
                break;
            case 'review_payment':
            case 'verify_payment':
            case 'reject_payment':
                OrderFinance::review($o, $r, $action);
                break;
            case 'request_refund':
            case 'approve_refund':
            case 'reject_refund':
            case 'send_refund':
            case 'verify_refund':
                OrderFinance::refund($o, $r, $action, $files);
                break;
            case 'review_prescription':
            case 'upload_prescription':
                if ($action === 'upload_prescription') {
                    $r->validate(['prescription' => ['required', ...OrderFiles::RULES]]);
                    $o->prescription_path = $files->put('prescriptions', $r->file('prescription'));
                    $o->rx_status = 'submitted';
                    $notes = null;
                } else {
                    $r->validate(['rx_status' => 'required|in:approved,correction,fitting', 'notes' => 'required|string|max:2000']);
                    if ($o->quote_state === 'pending') {
                        throw ValidationException::withMessages(['rx_status' => 'Resolve the open quote before further optical review.']);
                    }
                    $o->rx_status = $r->rx_status;
                    $notes = Crypt::encryptString($r->notes);
                }
                DB::table('prescription_reviews')->insert([
                    'order_id' => $o->id, 'actor_id' => $r->user()->id, 'status' => $o->rx_status,
                    'encrypted_notes' => $notes, 'document_path' => $o->prescription_path, 'created_at' => now(),
                ]);
                if ($o->status === 'accepted') {
                    $o->expires_at = null;
                    if ($o->rx_status === 'approved' && ! in_array($payment, ['submitted', 'review'])) {
                        OrderFinance::due($o);
                    }
                }
                break;
            case 'prepare':
                $o->status = 'preparing';
                break;
            case 'mark_ready':
                $r->validate(['checked' => 'accepted']);
                $o->status = 'ready';
                $o->pickup_secret = strtoupper(bin2hex(random_bytes(5)));
                break;
            case 'complete':
                $r->validate(['code' => 'required|string|max:20', 'collector' => 'required|string|max:100', 'checked' => 'accepted', 'notes' => 'nullable|string|max:500']);
                if (! $o->pickup_secret || ! hash_equals($o->pickup_secret, strtoupper($r->code))) {
                    throw ValidationException::withMessages(['code' => 'Check the single-use pickup code.']);
                }
                $o->status = 'completed';
                $o->completed_at = now();
                $o->pickup_secret = null;
                DB::table('handovers')->insert([
                    'order_id' => $o->id, 'branch_id' => $o->branch_id, 'actor_id' => $r->user()->id, 'collector' => $r->collector,
                    'collector_type' => $o->fulfillment === 'pickup' ? 'customer' : 'representative',
                    'checked' => true, 'notes' => $r->notes, 'created_at' => now(),
                ]);
                Inventory::order($o, 'sale');
                break;
            case 'receive_return':
                $r->validate(['frame_id' => 'required|integer', 'quantity' => 'required|integer|between:1,10', 'inspection' => 'required|string|max:500', 'resellable' => 'required|boolean']);
                $item = $o->items()->where('frame_id', $r->integer('frame_id'))->firstOrFail();
                $ids = ['order_id' => $o->id, 'frame_id' => $item->frame_id];
                $quantity = $r->integer('quantity');
                if (DB::table('order_returns')->where($ids)->sum('quantity') + $quantity > $item->quantity) {
                    throw ValidationException::withMessages(['quantity' => 'This exceeds the units still with the collector.']);
                }
                $id = DB::table('order_returns')->insertGetId($ids + [
                    'quantity' => $quantity, 'actor_id' => $r->user()->id, 'inspection' => $r->inspection, 'resellable' => $r->boolean('resellable'), 'created_at' => now(),
                ]);
                Inventory::returned($o, $item->frame_id, $quantity, $r->boolean('resellable'), 'return-'.$id);
                break;
            default:abort(404);
        }
        self::record($o, $action, $before, $reason);
    }

    private static function accept(Order $o): void
    {
        $o->status = 'accepted';
        // Methods are immutable. Preserve references to every offered destination even after deactivation.
        $ids = DB::table('payment_methods')->where(['branch_id' => $o->branch_id, 'active' => true])->pluck('id')->all();
        $o->terms = $o->terms + ['offered_methods' => $ids];
        if ($ids) {
            OrderFinance::due($o);
        }
    }

    private static function release(Order $o, string $status): void
    {
        $o->status = $status;
        $o->pickup_secret = null;
        $o->expires_at = null;
        $o->cancel_pending = false;
        DB::table('order_quotes')->where(['order_id' => $o->id, 'status' => 'pending'])->update(['status' => 'withdrawn', 'decided_at' => now()]);
        Inventory::order($o, 'release');
    }

    public static function expire(int $id): void
    {
        DB::transaction(function () use ($id) {
            $o = Order::whereKey($id)->lockForUpdate()->firstOrFail();
            if ($o->status !== 'accepted' || ! $o->expires_at?->isPast() || OrderFinance::transferReported($o) || $o->paid || $o->cancel_pending ||
                in_array($o->rx_status, ['submitted', 'correction', 'fitting']) ||
                DB::table('payments')->where('order_id', $id)->whereIn('status', ['submitted', 'review'])->exists() ||
                ! DB::table('payment_methods')->where(['branch_id' => $o->branch_id, 'active' => true])->exists()) {
                return;
            }
            self::release($o, 'expired');
            self::record($o, 'expired', ['status' => 'accepted'], 'Payment window ended');
        });
    }
}
