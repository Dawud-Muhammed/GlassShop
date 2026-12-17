<?php

namespace App\Shop;

use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class OrderFinance
{
    private const REFERENCE = ['required', 'string', 'max:100', 'regex:/^[a-z0-9][a-z0-9 ._\/-]*$/i'];

    public static function normalize(string $reference): string
    {
        return strtoupper(preg_replace('/[^a-zA-Z0-9]/', '', $reference));
    }

    public const PROVIDER = ['required', 'string', 'max:60', 'regex:/^[\pL\pN][\pL\pN &.()_-]*$/u'];

    public const INQUIRY_EVENTS = ['report_transfer', 'resolve_transfer', 'pay', 'late_payment'];

    public static function reviewQueue($query): void
    {
        $query->whereIn('id', DB::table('payments')->select('order_id')->whereIn('status', ['submitted', 'review']))
            ->orWhere(function ($q) {
                $q->where('status', 'accepted')->whereIn('id',
                    DB::table('order_events')->select('order_id')->whereIn('action', self::INQUIRY_EVENTS)
                        ->groupBy('order_id')->havingRaw("max(id) = max(id) filter (where action = 'report_transfer')"),
                );
            });
    }

    public static function transferReported(Order $o): bool
    {
        return $o->status === 'accepted' && DB::table('order_events')->where('order_id', $o->id)
            ->whereIn('action', self::INQUIRY_EVENTS)->latest('id')->value('action') === 'report_transfer';
    }

    public static function due(Order $o): void
    {
        if ($o->status !== 'accepted' || $o->paid || in_array($o->rx_status, ['submitted', 'correction', 'fitting'])) {
            return;
        }
        $hours = DB::table('branches')->where('id', $o->branch_id)->value('payment_hours');
        $o->expires_at = DB::table('payment_methods')->where(['branch_id' => $o->branch_id, 'active' => true])->exists()
            ? now()->utc()->addHours($hours)->setTimezone(config('app.timezone')) : null;
    }

    public static function submit(Order $o, Request $r, OrderFiles $files, bool $late = false): void
    {
        $r->validate([
            ...($late ? ['provider' => self::PROVIDER, 'account' => 'required|string|max:100'] : ['method_id' => 'required|integer']),
            'reference' => self::REFERENCE,
            'payment_date' => 'required|date_format:Y-m-d|before_or_equal:'.Region::today($o->branch_id),
            // Record an excess transfer for manual reconciliation. It can never be credited above the agreed total.
            'amount' => 'required|integer|min:1|max:9007199254740991',
            'evidence' => ['required', ...OrderFiles::RULES],
        ]);
        $destinations = DB::table('payment_methods')->where('branch_id', $o->branch_id)->sharedLock();
        if ($late) {
            $method = $destinations->whereRaw('lower(provider) = lower(?)', [$r->provider])
                ->when(isset($o->terms['offered_methods']), fn ($q) => $q->whereIn('id', $o->terms['offered_methods']))
                ->latest('id')->get()
                ->first(fn ($m) => self::normalize($m->account) === self::normalize($r->account));
            if (! $method) {
                throw ValidationException::withMessages(['account' => 'Check the receiving account against this branch’s payment records.']);
            }
        } else {
            $method = $destinations->where(['id' => $r->integer('method_id'), 'active' => true])->first();
        }
        if (! $method) {
            throw ValidationException::withMessages(['method_id' => 'Choose an active payment destination at this branch.']);
        }
        $identity = ['reference' => self::normalize($r->reference), 'provider' => $method->provider, 'account' => self::normalize($method->account)];
        if (self::credited($method->provider, $identity['account'], $identity['reference'])) {
            throw ValidationException::withMessages(['reference' => 'This reference was already verified. Contact the shop before transferring more funds.']);
        }
        DB::table('payments')->insert($identity + [
            'order_id' => $o->id, 'method_id' => $method->id,
            'destination' => json_encode(['holder' => $method->holder, 'account' => $method->account, 'instructions' => $method->instructions]),
            'payment_date' => $r->payment_date, 'amount' => $r->integer('amount'),
            'status' => 'submitted', 'created_at' => now(),
            'evidence_path' => $files->put('payments', $r->file('evidence')),
        ]);
        // A late submission while a reservation is still held must also be resolved.
        $o->expires_at = null;
    }

    private static function credited(string $provider, string $account, string $reference): bool
    {
        // Normalize provider spelling for custom methods as well as the original named methods.
        $key = preg_replace('/[^\pL\pN]/u', '', mb_strtolower($provider));

        return DB::table('payments')->where(compact('account', 'reference'))->where('status', 'verified')
            ->pluck('provider')->contains(fn ($name) => preg_replace('/[^\pL\pN]/u', '', mb_strtolower($name)) === $key);
    }

    public static function review(Order $o, Request $r, string $action): void
    {
        $query = DB::table('payments')->where('order_id', $o->id)->whereIn('status', ['submitted', 'review']);
        $payment = $query->firstOrFail();
        $updates = ['reviewer_id' => $r->user()->id, 'reviewed_at' => now()];
        if ($action === 'review_payment') {
            $updates['status'] = 'review';
        } elseif ($action === 'reject_payment') {
            $r->validate(['resolved' => 'accepted']);
            $updates += ['status' => 'rejected', 'reason' => $r->reason];
            self::due($o);
        } else {
            $r->validate([
                'account' => ['required', 'string', 'max:100'], 'reference' => self::REFERENCE, 'payment_date' => 'required|date_format:Y-m-d',
                'amount' => 'required|integer|min:1', 'matched' => 'accepted',
            ]);
            if ($payment->amount !== $r->integer('amount') || $payment->amount > $o->total - $o->paid ||
                $payment->payment_date !== $r->payment_date || $payment->reference !== self::normalize($r->reference)
                || $payment->account !== self::normalize($r->account)) {
                throw ValidationException::withMessages(['amount' => 'The received transfer does not match. Resolve the discrepancy before continuing.']);
            }
            // Serialize competing cross-branch credits before the normalized check.
            DB::select('select pg_advisory_xact_lock(hashtextextended(?, 0))', [$payment->account.'|'.$payment->reference]);
            if (self::credited($payment->provider, $payment->account, $payment->reference)) {
                throw ValidationException::withMessages(['reference' => 'Already verified. Reconcile this transfer before continuing.']);
            }
            $updates += ['status' => 'verified', 'verified_at' => now()];
            $o->paid += $payment->amount;
            if ($o->status === 'accepted' && $o->paid === $o->total) {
                $o->status = 'confirmed';
            } else {
                self::due($o);
            }
        }
        $query->update($updates);
    }

    public static function refund(Order $o, Request $r, string $action, OrderFiles $files): void
    {
        if ($action === 'request_refund') {
            $r->validate(['amount' => 'required|integer|min:1|max:'.($o->paid - $o->refunded)]);
            DB::table('refunds')->insert([
                'order_id' => $o->id, 'reason' => $r->reason, 'amount' => $r->integer('amount'),
                'created_at' => now(), 'status' => 'requested',
            ]);

            return;
        }
        $query = DB::table('refunds')->where('order_id', $o->id)->whereIn('status', ['requested', 'approved', 'submitted']);
        $refund = $query->firstOrFail();
        if ($action === 'verify_refund') {
            $r->validate(['matched' => 'accepted', 'amount' => 'required|integer|min:1', 'reference' => self::REFERENCE]);
            if ($refund->amount !== $r->integer('amount') || $refund->reference !== self::normalize($r->reference)
                || $refund->amount > $o->paid - $o->refunded) {
                throw ValidationException::withMessages(['amount' => 'Repayment details do not match the approved refund.']);
            }
            $o->refunded += $refund->amount;
            $query->update(['status' => 'verified', 'verified_at' => now(), 'verifier_id' => $r->user()->id]);
        } elseif ($action === 'send_refund') {
            $r->validate(['reference' => self::REFERENCE, 'evidence' => ['required', ...OrderFiles::RULES]]);
            $query->update(['status' => 'submitted', 'reference' => self::normalize($r->reference), 'evidence_path' => $files->put('refunds', $r->file('evidence'))]);
        } else {
            if ($refund->status === 'submitted') {
                $r->validate(['resolved' => 'accepted']);
            }
            $query->update([
                'status' => $action === 'approve_refund' ? 'approved' : 'rejected',
                'reviewer_id' => $r->user()->id, 'reviewed_at' => now(), 'decision' => $r->reason,
            ]);
        }
    }
}
