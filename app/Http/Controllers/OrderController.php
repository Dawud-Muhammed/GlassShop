<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Grants;
use App\Shop\Inventory;
use App\Shop\OrderFiles;
use App\Shop\OrderHistory;
use App\Shop\OrderPricing;
use App\Shop\OrderWorkflow;
use App\Shop\Region;
use App\Shop\ShoppingBag;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response as InertiaResponse;

class OrderController extends Controller
{
    public function index(Request $request): InertiaResponse
    {
        return Inertia::render('Orders', OrderHistory::page($request));
    }

    public function staff(Request $request): InertiaResponse
    {
        $branch = Access::active($request->user());
        abort_unless($branch && Access::allows($request->user(), 'orders.view', $branch), 403);

        return Inertia::render('Orders', OrderHistory::page($request, $branch));
    }

    public function checkout(ShoppingBag $bag): InertiaResponse
    {
        $checkout = $bag->checkout();
        $branches = DB::table('branches')->where(['active' => true, 'pickup' => true]);
        foreach ($checkout['items'] as $item) {
            $branches->whereIn('id', DB::table('stock_levels')->where('frame_id', $item['frame']->id)
                ->where('available', '>=', $item['quantity'])->select('branch_id'));
        }

        $branches = $branches->orderBy('name')->get()
            ->map(fn ($branch) => OrderPricing::checkout($branch, $checkout['items']));
        $terms = $branches->mapWithKeys(fn ($b) => [$b['id'] => hash('sha256', json_encode($b, JSON_THROW_ON_ERROR))])->all();
        if (session()->has('checkout.terms') && session('checkout.terms') !== $terms) {
            // A second tab reviewing changed terms must not authorize a stale submission.
            $checkout['token'] = (string) Str::uuid();
            session(['checkout.token' => $checkout['token']]);
        }
        session(['checkout.terms' => $terms]);

        return Inertia::render('Checkout', $checkout + [
            'branches' => $branches, 'preferredBranch' => session('preferred_branch'),
        ]);
    }

    public function store(Request $request, ShoppingBag $bag, OrderFiles $files): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['required', 'string', 'max:30', 'regex:/^\+?(?:[ ()-]*[0-9]){7,15}[ ()-]*$/'],
            'token' => ['required', 'uuid'],
            'prescription' => ['nullable', ...OrderFiles::RULES],
            'branch_id' => 'required|integer',
            'fulfillment' => 'required|in:pickup,delivery',
            'address' => 'exclude_unless:fulfillment,delivery|nullable|string|max:500',
            'postal' => 'exclude_unless:fulfillment,delivery|nullable|string|max:30',
            'lens' => 'nullable|string|max:100',
        ], ['phone.regex' => 'Enter a phone number with 7 to 15 digits.']);
        [$created, $number] = DB::transaction(function () use ($request, $data, $bag, $files) {
            $user = Grants::lockActor($request, exclusive: true);
            $existing = Order::where('user_id', $user->id)->where('checkout_token', $data['token'])->value('number');
            if ($existing) {
                return [false, $existing];
            }
            DB::table('shop_settings')->where('id', 1)->sharedLock()->firstOrFail(['id']);
            $branch = DB::table('branches')->where(['id' => $data['branch_id'], 'pickup' => true, 'active' => true])->sharedLock()->first();
            if (! $branch) {
                throw ValidationException::withMessages(['branch_id' => 'Choose an eligible branch and fulfillment method.']);
            }
            $items = $bag->lockForCheckout($data['token']);
            $review = OrderPricing::checkout($branch, $items);
            if (session('checkout.terms.'.$branch->id) !== hash('sha256', json_encode($review, JSON_THROW_ON_ERROR))) {
                throw ValidationException::withMessages(['branch_id' => 'This branch or its charges changed. Review the current terms before submitting.']);
            }
            $option = collect($review['options'])->firstWhere('id', $data['lens'] ?? 'frame-only');
            $price = $option[$data['fulfillment']] ?? null;
            if (! $price) {
                throw ValidationException::withMessages(['branch_id' => 'Review your lens preference and choose an eligible fulfillment method.']);
            }
            $terms = $review['terms'] + ['lens' => Arr::only($option, ['id', 'label', 'amount'])];
            $address = null;
            if ($data['fulfillment'] === 'delivery' && $terms['address_required']) {
                $request->validate(['address' => 'required', 'postal' => $terms['postal_required'] ? 'required' : 'nullable']);
                $address = trim($data['address'].' '.($data['postal'] ?? ''));
            }
            $file = $request->file('prescription');
            if ($file && ! $review['compatible']) {
                throw ValidationException::withMessages(['prescription' => 'A prescription is not needed for these products. Remove the attachment before ordering.']);
            }
            $order = Order::forceCreate([
                'number' => 'LU-'.strtoupper(bin2hex(random_bytes(6))),
                'checkout_token' => $data['token'], 'user_id' => $user->id,
                'name' => $data['name'], 'phone' => Region::phone($data['phone']), 'status' => 'requested',
                'branch_id' => $branch->id, 'branch_name' => $branch->name,
                'fulfillment' => $data['fulfillment'], 'address' => $address,
                'terms' => $terms, 'lens' => $option['id'],
                'prescription_path' => $file ? $files->put('prescriptions', $file) : null,
                'rx_status' => $file ? 'submitted' : null,
                'total' => $price['total'],
            ])->refresh();
            foreach ($items as ['frame' => $frame,'quantity' => $quantity]) {
                $order->items()->create([
                    'frame_id' => $frame->id, 'sku' => $frame->sku, 'name' => $frame->name, 'price' => $frame->price, 'quantity' => $quantity,
                    'variant' => $frame->only(['color', 'color_name', 'fit', 'finish', 'size', 'material', 'shape', 'barcode',
                        'selling_price', 'discount_price', 'lens_type', 'lens_color', 'lens_height', 'lens_width',
                        'bridge_width', 'temple_length', 'frame_width', 'fit_note'])
                        + $frame->product->only(['brand', 'manufacturer', 'category', 'collection', 'silhouette', 'warranty', 'uv', 'specifications', 'prescription']),
                ]);
            }
            DB::table('order_quotes')->insert([
                'order_id' => $order->id, 'charges' => json_encode($price['charges'], JSON_THROW_ON_ERROR), 'total' => $order->total, 'status' => 'accepted',
                'actor_id' => $user->id, 'created_at' => now(), 'decided_at' => now(),
            ]);
            Inventory::order($order, 'reserve');
            OrderWorkflow::record($order, 'requested');

            return [true, $order->number];
        });
        if ($created) {
            $bag->clear();
        }

        return to_route('orders.index')->with('success', $created ? "Request $number received. Your branch will review the order." : "Request $number was already received. No duplicate order was placed.");
    }

    public function customerAction(Request $r, Order $order, string $action, OrderFiles $files): RedirectResponse
    {
        abort_unless(in_array($action, OrderWorkflow::CUSTOMER, true), 403);

        return $this->change($r, $order, $action, $files);
    }

    public function staffAction(Request $r, Order $order, string $action, OrderFiles $files): RedirectResponse
    {
        $permission = OrderWorkflow::STAFF[$action] ?? abort(403);

        return $this->change($r, $order, $action, $files, $permission);
    }

    private function change(Request $r, Order $order, string $action, OrderFiles $files, ?string $permission = null): RedirectResponse
    {
        try {
            DB::transaction(function () use ($order, $action, $r, $files, $permission) {
                $actor = Grants::lockActor($r);
                Gate::forUser($actor)->authorize('view', $order);
                if ($permission) {
                    $branchId = Access::requireBranch($r, $permission);
                    abort_unless($order->branch_id === $branchId && Access::allows($actor, explode('.', $permission)[0].'.view', $branchId), 403);
                }
                DB::table('shop_settings')->where('id', 1)->sharedLock()->firstOrFail(['id']);
                $branch = DB::table('branches')->where('id', $order->branch_id)->sharedLock()->firstOrFail(['active']);
                abort_unless($branch->active || $r->user()->role === 'customer', 403);
                $locked = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();
                OrderWorkflow::change($locked, $action, $r, $files);
            });
        } catch (UniqueConstraintViolationException $e) {
            if (! in_array($action, ['verify_payment', 'send_refund'])) {
                throw $e;
            }
            throw ValidationException::withMessages(['reference' => 'This transfer reference is already in use. Reconcile the transfer before continuing.']);
        }

        return back()->with('success', 'Order updated.');
    }

    public function prescription(Order $order): Response
    {
        Gate::authorize('document', [$order, 'prescriptions']);
        Activity::record('prescriptions.download', $order->branch_id, $order->number);

        return OrderFiles::download($order->prescription_path, 'prescription-'.$order->number);
    }

    public function file(Request $r, Order $order, string $type, int $id): Response
    {
        if ($type === 'qr') {
            Gate::authorize('view', $order);
            abort_unless($r->user()->role === 'customer' && $order->status === 'accepted' && ! $order->cancel_pending, 403);
            abort_if(in_array($order->rx_status, ['submitted', 'correction', 'fitting'])
                || DB::table('payments')->where('order_id', $order->id)->whereIn('status', ['submitted', 'review'])->exists(), 403);
            $path = DB::table('payment_methods')->where(['id' => $id, 'branch_id' => $order->branch_id, 'active' => true])->value('qr_path');
        } elseif ($type === 'prescriptions') {
            Gate::authorize('document', [$order, 'prescriptions']);
            $path = DB::table('prescription_reviews')->where(['id' => $id, 'order_id' => $order->id])->value('document_path');
        } else {
            abort_unless(in_array($type, ['payments', 'refunds']), 404);
            Gate::authorize('document', [$order, $type]);
            $path = DB::table($type)->where(['id' => $id, 'order_id' => $order->id])->value('evidence_path');
        }
        Activity::record($type.'.download', $order->branch_id, $order->number.' #'.$id);

        return OrderFiles::download($path, $type.'-'.$id);
    }

    public function receipt(Order $order, int $id): Response
    {
        Gate::authorize('document', [$order, 'payments', 'view']);
        $payment = DB::table('payments')->where(['id' => $id, 'order_id' => $order->id, 'status' => 'verified'])->firstOrFail();
        Activity::record('payments.receipt', $order->branch_id, $order->number.' #'.$id);

        return $this->printDocument($order, $payment);
    }

    public function invoice(Order $order): Response
    {
        Gate::authorize('document', [$order, 'payments', 'view']);
        abort_unless(in_array($order->status, ['accepted', 'confirmed', 'preparing', 'ready', 'completed']) || $order->paid > 0, 404);
        Activity::record('payments.invoice', $order->branch_id, $order->number);

        return $this->printDocument($order);
    }

    private function printDocument(Order $order, ?object $payment = null): Response
    {
        $terms = ($order->terms ?? []) + Region::LEGACY;
        $quote = DB::table('order_quotes')->where(['order_id' => $order->id, 'status' => 'accepted'])->latest('id')->firstOrFail();
        $charges = json_decode($quote->charges, true, flags: JSON_THROW_ON_ERROR);
        $contact = $order->user_id === auth()->id() || Access::allows(auth()->user(), 'customers.view', $order->branch_id);
        $issued = $payment?->verified_at ?? DB::table('order_events')->where('order_id', $order->id)
            ->whereIn('action', ['accept', 'agree'])->value('created_at') ?? $quote->created_at;
        $document = ($terms['invoice_prefix'] ?? 'INV').'-'.$order->number.($payment ? '-R'.$payment->id : '');

        return response()->view('orders.document', compact('terms', 'quote', 'charges', 'payment', 'order', 'contact', 'issued', 'document'), 200, [
            'Cache-Control' => 'private, no-store', 'X-Robots-Tag' => 'noindex, nofollow', 'Referrer-Policy' => 'no-referrer',
        ]);
    }
}
