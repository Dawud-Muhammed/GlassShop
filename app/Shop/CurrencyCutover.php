<?php

namespace App\Shop;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

final class CurrencyCutover
{
    private static function catalogue(bool $lock = false)
    {
        return DB::table('frames')->orderBy('id')->when($lock, fn ($q) => $q->lockForUpdate())
            ->get(['id', 'sku', 'selling_price', 'discount_price', 'cost']);
    }

    public static function review(): array
    {
        $catalogue = self::catalogue();

        return [
            'etag' => hash('sha256', $catalogue->toJson()), 'catalogue' => $catalogue,
            'blockers' => self::blockers(),
        ];
    }

    private static function blockers(): array
    {
        $issues = [];
        if (DB::table('orders')->whereNotIn('status', ['completed', 'rejected', 'cancelled', 'expired'])
            ->orWhere('cancel_pending', true)->orWhere(fn ($q) => $q->where('status', '!=', 'completed')->whereColumn('paid', '>', 'refunded'))->exists()) {
            $issues[] = 'Resolve open orders, cancellations and remaining balances first.';
        }
        if (DB::table('payments')->whereIn('status', ['submitted', 'review'])->exists() || DB::table('refunds')->whereIn('status', ['requested', 'approved', 'submitted'])->exists()) {
            $issues[] = 'Reconcile pending payment evidence and refunds before switching.';
        }
        if (DB::table('payment_methods')->where('active', true)->exists()) {
            $issues[] = 'Disable every active payment destination. Add reviewed destinations for the new currency after switching.';
        }

        return $issues;
    }

    // Called inside the transaction holding the exclusive shop settings lock.
    public static function apply(array $current, array $next, array $input, int $branch): void
    {
        if ($next['currency'] === $current['currency'] && $next['precision'] === $current['precision']) {
            return;
        }

        if (DB::table('orders')->whereRaw("COALESCE(terms->>'currency','ETB') = ?", [$next['currency']])
            ->whereRaw("COALESCE((terms->>'precision')::int,2) <> ?", [$next['precision']])->exists()) {
            throw ValidationException::withMessages(['currency' => 'This currency already has issued documents using a different precision. Keep their precision.']);
        }
        if ($issues = self::blockers()) {
            throw ValidationException::withMessages(['currency' => implode(' ', $issues)]);
        }
        // Nonzero fees need an explicit replacement, even if the owner chooses zero
        // or wishes to keep the previous number of minor units.
        $charges = [];
        if ($current['delivery_fee'] || $next['delivery_fee']) {
            $charges['delivery'] = $next['delivery_fee'];
        }
        $prior = array_column($current['lens_options'], 'amount', 'id');
        foreach ($next['lens_options'] as $lens) {
            if ($lens['amount'] || ($prior[$lens['id']] ?? 0)) {
                $charges['lens-'.$lens['id']] = $lens['amount'];
            }
        }
        foreach ($charges as $key => $amount) {
            $replacement = $input['charges'][$key] ?? null;
            if (! is_int($replacement) || $replacement !== $amount) {
                throw ValidationException::withMessages(['charges' => 'Enter a new amount for every delivery and lens charge in the currency review. Enter zero to remove a charge.']);
            }
        }
        $catalogue = self::catalogue(true);
        $check = Validator::make($input, [
            'confirmed' => 'accepted', 'etag' => 'required|string', 'prices' => 'present|array|size:'.$catalogue->count(),
            'prices.*' => 'array:selling_price,discount_price,cost',
            'prices.*.selling_price' => 'required|integer|between:1,999999999',
            'prices.*.discount_price' => 'nullable|integer|min:1|lt:prices.*.selling_price',
            'prices.*.cost' => 'nullable|integer|between:0,999999999',
        ], ['confirmed.accepted' => 'Review the replacement prices, costs, delivery and lens charges and confirm the currency change.'])->validate();
        if (! hash_equals(hash('sha256', $catalogue->toJson()), $check['etag'])) {
            throw ValidationException::withMessages(['currency' => 'The catalogue has changed. Refresh the price list and review all replacements again.']);
        }
        foreach ($catalogue as $item) {
            $row = $check['prices'][$item->id] ?? null;
            if (! $row || ($item->cost !== null && ! isset($row['cost']))) {
                throw ValidationException::withMessages(['currency' => 'Enter a replacement selling price and any known cost for '.$item->sku.'.']);
            }
            $values = ['selling_price' => (int) $row['selling_price'], 'cost' => $row['cost'] ?? null,
                'discount_price' => $row['discount_price'] ?? null, 'price' => $row['discount_price'] ?? $row['selling_price'], 'updated_at' => now()];
            DB::table('frames')->where('id', $item->id)->update($values);
            Activity::record('settings.reprice', $branch, 'frame:'.$item->id,
                ['currency' => $current['currency'], 'selling_price' => $item->selling_price, 'discount_price' => $item->discount_price],
                ['currency' => $next['currency'], 'selling_price' => $values['selling_price'], 'discount_price' => $values['discount_price'], 'cost_replaced' => $item->cost !== null]);
        }
    }
}
