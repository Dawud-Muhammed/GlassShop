<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\User;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Branding;
use App\Shop\Inventory;
use App\Shop\OrderFiles;
use App\Shop\OrderHistory;
use App\Shop\OrderWorkflow;
use App\Shop\ShoppingBag;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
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

        return Inertia::render('Checkout', $checkout + ['branches' => $branches->orderBy('name')->get(['id', 'name', 'address', 'hours'])]);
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
            'address' => 'exclude_unless:fulfillment,delivery|required|string|max:500',
            'lens' => 'nullable|in:frame-only,single-vision,blue-filter,sun-rx',
        ], ['phone.regex' => 'Enter a phone number with 7 to 15 digits.']);
        $created = DB::transaction(function () use ($request, $data, $bag, $files) {
            $user = User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            if (Order::where('user_id', $user->id)->where('checkout_token', $data['token'])->exists()) {
                return false;
            }
            $shop = Branding::details();
            $branch = DB::table('branches')->where(['id' => $data['branch_id'], 'pickup' => true, 'active' => true])->sharedLock()->first();
            if (! $branch || ($data['fulfillment'] === 'delivery' && ! ($shop['delivery_enabled'] ?? true))) {
                throw ValidationException::withMessages(['branch_id' => 'Choose an eligible branch and fulfillment method.']);
            }
            $items = $bag->lockForCheckout($data['token']);
            $file = $request->file('prescription');
            $order = Order::forceCreate([
                'number' => 'LU-'.strtoupper(bin2hex(random_bytes(6))),
                'checkout_token' => $data['token'], 'user_id' => $user->id,
                'name' => $data['name'], 'phone' => $data['phone'], 'status' => 'requested',
                'branch_id' => $branch->id, 'branch_name' => $branch->name,
                'fulfillment' => $data['fulfillment'], 'address' => $data['address'] ?? null,
                'terms' => Arr::only($shop, ['name', 'pickup', 'delivery', 'policies']) + ['branch_address' => $branch->address, 'branch_phone' => $branch->phone],
                'lens' => $data['lens'] ?? 'frame-only',
                'prescription_path' => $file ? $files->put('prescriptions', $file) : null,
                'rx_status' => $file ? 'submitted' : null,
                'total' => $items->sum(fn ($item) => $item['frame']->price * $item['quantity']),
            ])->refresh();
            foreach ($items as ['frame' => $frame,'quantity' => $quantity]) {
                $order->items()->create([
                    'frame_id' => $frame->id, 'sku' => $frame->sku, 'name' => $frame->name, 'price' => $frame->price, 'quantity' => $quantity,
                    'variant' => $frame->only(['color', 'fit', 'finish', 'size', 'material', 'shape', 'barcode', 'selling_price', 'lens_type', 'lens_color']),
                ]);
            }
            DB::table('order_quotes')->insert([
                'order_id' => $order->id, 'charges' => '[]', 'total' => $order->total, 'status' => 'accepted',
                'actor_id' => $user->id, 'created_at' => now(), 'decided_at' => now(),
            ]);
            Inventory::order($order, 'reserve');
            OrderWorkflow::record($order, 'requested');

            return true;
        });
        if ($created) {
            $bag->clear();
        }

        return to_route('orders.index')->with('success', $created ? 'Request received. Your branch will review the order.' : 'This request has already been placed.');
    }

    public function customerAction(Request $r, Order $order, string $action, OrderFiles $files): RedirectResponse
    {
        abort_unless(in_array($action, OrderWorkflow::CUSTOMER, true), 403);

        return $this->change($r, $order, $action, $files);
    }

    public function staffAction(Request $r, Order $order, string $action, OrderFiles $files): RedirectResponse
    {
        $permission = OrderWorkflow::STAFF[$action] ?? abort(403);
        $branch = Access::requireBranch($r, $permission);
        abort_unless($order->branch_id === $branch && Access::allows($r->user(), explode('.', $permission)[0].'.view', $branch), 403);

        return $this->change($r, $order, $action, $files);
    }

    private function change(Request $r, Order $order, string $action, OrderFiles $files): RedirectResponse
    {
        Gate::authorize('view', $order);
        try {
            DB::transaction(function () use ($order, $action, $r, $files) {
                if ($r->user()->role !== 'customer') {
                    abort_unless(DB::table('branches')->where(['id' => $order->branch_id, 'active' => true])->sharedLock()->first(), 403);
                }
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
            $path = DB::table('payment_methods')->where(['id' => $id, 'branch_id' => $order->branch_id, 'active' => true])->value('qr_path');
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
        $body = implode("\n", [
            ($order->terms['name'] ?? Branding::details()['name']).' · '.$order->branch_name,
            'Payment receipt #'.$payment->id, 'Order '.$order->number,
            ($order->user_id === auth()->id() || Access::allows(auth()->user(), 'customers.view', $order->branch_id) ? 'Customer '.$order->name : ''), 'Amount ETB '.number_format($payment->amount / 100, 2),
            'Transfer '.$payment->provider.' · '.$payment->reference,
            'Payment date '.$payment->payment_date, 'Verified '.$payment->verified_at.' EAT',
        ]);

        return response($body,200,['Content-Type' => 'text/plain; charset=utf-8', 'Cache-Control' => 'private, no-store',
            'Content-Disposition' => 'attachment; filename="receipt-'.$id.'.txt"']);
    }
}
