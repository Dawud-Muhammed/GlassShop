<?php

namespace App\Shop;

use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

final class OrderPricing
{
    /** Snapshot only the approved public terms and immutable formatting and pricing rules. */
    public static function terms(object $branch, array $shop): array
    {
        return Arr::only($shop, [
            'name', 'legal_name', 'business_id', 'logoUrl', 'addresses', 'contacts', 'pickup',
            'delivery', 'policies', 'handover_policy', 'delivery_fee', 'tax_bps', 'tax_label',
            'tax_inclusive', 'rounding', 'receipt_footer', 'invoice_prefix', 'currency', 'precision',
            'decimal_separator', 'group_separator', 'time_zone', 'clock', 'date_format', 'storage_zone',
            'delivery_enabled', 'address_required', 'postal_required', 'postal_label', 'delivery_areas',
            'preparation', 'fitting', 'closures',
        ]) + [
            'branch_address' => $branch->address, 'branch_phone' => $branch->phone,
            'branch_hours' => $branch->hours,
        ];
    }

    public static function checkout(object $branch, Collection $items): array
    {
        $shop = Branding::details($branch->id);
        $terms = self::terms($branch, $shop);
        $subtotal = $items->sum(fn ($line) => $line['frame']->price * $line['quantity']);
        $options = [];
        $compatible = $items->contains(fn ($line) => $line['frame']->product->prescription !== false
            && ! str_starts_with(strtolower($line['frame']->product->category ?? ''), 'accessor'));
        foreach ($shop['lens_options'] as $option) {
            if (! $compatible && $option['id'] !== 'frame-only') {
                continue;
            }
            $options[] = $option + [
                'pickup' => self::quote($subtotal, $terms, $option, false),
                'delivery' => $shop['delivery_enabled'] ? self::quote($subtotal, $terms, $option, true) : null,
            ];
        }
        if (! $options) {
            $option = ['id' => 'frame-only', 'label' => 'No additional lenses', 'amount' => 0];
            $options[] = $option + [
                'pickup' => self::quote($subtotal, $terms, $option, false),
                'delivery' => $shop['delivery_enabled'] ? self::quote($subtotal, $terms, $option, true) : null,
            ];
        }

        return [
            'id' => $branch->id, 'name' => $branch->name, 'address' => $branch->address, 'hours' => $branch->hours,
            'terms' => $terms, 'options' => $options, 'compatible' => $compatible,
        ];
    }

    /** Both the initial request and every proposed quote use the same tax and fulfillment terms. */
    public static function quote(int $subtotal, array $terms, ?array $lens, bool $delivery, array $adjustments = []): array
    {
        $charges = [];
        if ($lens['amount'] ?? 0) {
            $charges[] = ['label' => $lens['label'], 'amount' => $lens['amount']];
        }
        if ($delivery && ($terms['delivery_fee'] ?? 0)) {
            $charges[] = ['label' => 'Owner-arranged delivery', 'amount' => $terms['delivery_fee']];
        }
        $charges = [...$charges, ...$adjustments];
        $total = $subtotal + array_sum(array_column($charges, 'amount'));
        if ($total < 1) {
            throw ValidationException::withMessages(['charges' => 'The final amount must be positive.']);
        }
        if ($rate = $terms['tax_bps'] ?? 0) {
            // Round once on the order total. Inclusive pricing backs the tax out of the gross.
            $inclusive = $terms['tax_inclusive'];
            $divisor = 10000 + ($inclusive ? $rate : 0);
            $remainder = ($total % $divisor) * $rate;
            $tax = intdiv($total, $divisor) * $rate + intdiv($remainder, $divisor);
            $twice = ($remainder % $divisor) * 2;
            if ($terms['rounding'] !== 'down' && ($twice > $divisor ||
                ($twice === $divisor && ($terms['rounding'] === 'half_up' || $tax % 2)))) {
                $tax++;
            }
            $charges[] = ['label' => $terms['tax_label'], 'amount' => $tax, 'included' => $inclusive];
            if (! $inclusive) {
                $total += $tax;
            }
        }

        return compact('total', 'charges');
    }
}
