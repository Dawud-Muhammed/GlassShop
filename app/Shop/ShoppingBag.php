<?php

namespace App\Shop;

use App\Models\Frame;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ShoppingBag
{
    public function __construct(private readonly Request $request) {}

    public function set(Frame $frame, int $quantity): void
    {
        $bag = $this->request->session()->get('bag', []);
        if ($quantity === 0) {
            unset($bag[$frame->id]);
        } else {
            abort_unless($frame->active, 404);
            if ($quantity > $frame->stock) {
                throw ValidationException::withMessages([
                    'quantity' => "Only {$frame->stock} available for {$frame->name}.",
                ]);
            }
            $bag[$frame->id] = $quantity;
        }

        $this->request->session()->put('bag', $bag);
        $this->request->session()->forget('checkout');
    }

    /** @return Collection<int, array{frame:Frame, quantity:int}> */
    public function items(bool $lock = false): Collection
    {
        $quantities = $this->request->session()->get('bag', []);

        return Frame::whereKey(array_keys($quantities))->orderBy('id')
            ->when($lock, fn ($query) => $query->lockForUpdate())
            ->get()
            ->map(fn (Frame $frame) => ['frame' => $frame, 'quantity' => $quantities[$frame->id]]);
    }

    public function checkout(): array
    {
        $items = $this->items();
        $this->checkStock($items);
        $digest = $this->digest($items);
        $session = $this->request->session();

        if ($session->get('checkout.digest') !== $digest) {
            $session->put('checkout', ['digest' => $digest, 'token' => (string) Str::uuid()]);
        }

        return ['items' => $items, 'token' => $session->get('checkout.token')];
    }

    /** Must be called inside the order transaction. */
    public function lockForCheckout(string $token): Collection
    {
        $session = $this->request->session();
        if ($token !== $session->get('checkout.token')) {
            $this->reject('Checkout has changed. Review your bag and try again.');
        }

        $items = $this->items(lock: true);
        $this->checkStock($items);
        if ($this->digest($items) !== $session->get('checkout.digest')) {
            $this->reject('A frame or price has changed. Review your bag before ordering.');
        }

        return $items;
    }

    public function clear(): void
    {
        $this->request->session()->forget(['bag', 'checkout']);
    }

    private function digest(Collection $items): string
    {
        $quote = $items->map(fn ($item) => [
            $item['quantity'],
            $item['frame']->only(['id', 'sku', 'name', 'price', 'shape', 'color', 'sun', 'fit', 'material', 'finish', 'size', 'lens_type', 'lens_color', 'barcode']),
        ]);

        return hash('sha256', $quote->toJson());
    }

    private function checkStock(Collection $items): void
    {
        if ($items->isEmpty()) {
            $this->reject('Your bag is empty.');
        }

        foreach ($items as ['frame' => $frame, 'quantity' => $quantity]) {
            if (! $frame->active || $quantity > $frame->stock) {
                $this->reject("The requested quantity of {$frame->name} is unavailable. Please update your bag.");
            }
        }
    }

    private function reject(string $message): never
    {
        throw ValidationException::withMessages(['bag' => $message])->redirectTo(route('bag'));
    }
}
