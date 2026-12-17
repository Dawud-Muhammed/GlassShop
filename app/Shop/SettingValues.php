<?php

namespace App\Shop;

use App\Models\Frame;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class SettingValues
{
    public const FINANCE = ['currency', 'precision', 'tax_label', 'tax_bps', 'tax_inclusive', 'rounding', 'invoice_prefix', 'receipt_footer', 'delivery_fee', 'lens_options'];

    public const HERO_RULES = [
        'hero' => 'required|array|list|between:2,3',
        'hero.0' => 'required|string|max:18',
        'hero.1' => 'required|string|max:18',
        'hero.2' => 'nullable|string|max:18',
    ];

    public static function validate(array $changed, array $before, bool $branch): array
    {
        // Do not silently strip unsupported keys or accept a branch edit to central policy.
        $permitted = $branch ? Branding::OVERRIDES : array_keys(Branding::CONTENT + Branding::BUSINESS + Branding::COMMUNICATIONS + ['name' => '']);
        abort_if(array_diff(array_keys($changed), $permitted), 403);
        $label = 'nullable|string|max:1500';
        $short = 'nullable|string|max:160';
        $money = 'required|integer|between:0,999999999';
        $color = ['required', 'regex:/^#[a-fA-F0-9]{6}$/'];
        $rules = [
            'name' => ['required', 'string', 'max:40', 'not_regex:/[\x00-\x1F\x7F]/'],
            'legal_name' => $short, 'business_id' => $short, 'primary' => $color, 'accent' => $color,
            'typography' => 'required|in:DM Sans,System,Georgia', 'footer' => $label, 'size_guide' => $label,
            'services' => $label, 'closures' => 'nullable|string|max:2000', 'handover_policy' => $label, 'fitting' => $label, 'preparation' => $label,
            'dimensions' => 'required|array:lens_width,bridge_width,temple_length,lens_height,frame_width|size:5',
            'dimensions.*' => 'required|string|max:40',
            'delivery_areas' => $label, 'delivery_fee' => $money, 'address_required' => 'required|boolean', 'postal_required' => 'required|boolean', 'postal_label' => 'required|string|max:48',
            'time_zone' => 'required|timezone:all', 'country' => 'required|string|regex:/^[A-Z]{2}$/', 'currency' => 'required|string|regex:/^[A-Z]{3}$/',
            'precision' => 'required|integer|in:0,2,3', 'dial_code' => 'required|string|regex:/^\+[1-9][0-9]{0,3}$/',
            'decimal_separator' => ['required', Rule::in(['.', ','])], 'group_separator' => ['nullable', Rule::in([' ', '.', ',', 'space', 'none'])],
            'date_format' => 'required|in:d/m/Y,m/d/Y,Y-m-d,d M Y', 'clock' => 'required|integer|in:12,24', 'week_start' => 'required|integer|between:0,6',
            'tax_label' => 'required|string|max:48', 'tax_bps' => 'required|integer|between:0,10000', 'tax_inclusive' => 'required|boolean',
            'rounding' => 'required|in:half_up,half_even,down', 'invoice_prefix' => 'required|string|max:24|regex:/^[A-Z0-9-]+$/', 'receipt_footer' => $label,
            'lens_options' => 'required|list|min:1|max:32', 'lens_options.*' => 'array:id,label,amount',
            'lens_options.*.id' => 'required|string|distinct|regex:/^[a-z0-9-]{1,40}$/', 'lens_options.*.label' => 'required|string|max:80', 'lens_options.*.amount' => $money,
            'public_url' => ['nullable', 'url:https', 'max:255', 'regex:~^https://[a-zA-Z0-9.-]+/?$~'],
            'sender' => ['nullable', 'string', 'max:100', 'not_regex:/[\x00-\x1F\x7F]/'], 'reply_to' => 'nullable|email|max:254',
            'invite_intro' => $label, 'reset_intro' => $label, 'update_intro' => $label, 'customer_email' => 'required|boolean', 'staff_email' => 'required|boolean',
            'alert_recipients' => 'array|list|max:100', 'alert_recipients.*' => ['integer', 'distinct', Rule::exists('users', 'id')->where(fn ($q) => $q->whereIn('role', ['owner', 'staff'])->whereNull('suspended_at'))],
            ...self::HERO_RULES,
            'featured' => 'array|list|max:24', 'featured.*' => ['integer', 'distinct', Rule::exists('frames', 'id')->where('active', true)],
            'featured_model' => 'nullable|integer',
            'collections' => 'array|list|max:16', 'collections.*' => ['string', 'distinct', Rule::in(json_decode(DB::table('catalog_fields')->where('key', 'collection')->value('choices') ?? '[]', true))],
            'socials' => 'array|list|max:8', 'socials.*' => 'url:https|max:500',
            'addresses' => 'nullable|string|max:800', 'contacts' => 'nullable|string|max:800', 'hours' => 'nullable|string|max:240',
            'about' => 'nullable|string|max:4000', 'contact' => 'nullable|string|max:4000', 'policies' => 'nullable|string|max:8000',
            'promotion' => 'nullable|string|max:240', 'pickup' => $label, 'delivery' => $label, 'delivery_enabled' => 'required|boolean',
        ];
        $data = Validator::make($changed, Arr::where($rules, fn ($rule, $key) => array_key_exists(explode('.', $key)[0], $changed)))->validate();
        if (isset($data['hero']) && blank($data['hero'][2] ?? null)) {
            unset($data['hero'][2]);
        }
        foreach ($data as $key => $value) {
            $default = (Branding::BUSINESS + Branding::CONTENT + Branding::COMMUNICATIONS)[$key] ?? null;
            if (is_bool($default)) {
                $data[$key] = (bool) $value;
            }
            if (is_int($default)) {
                $data[$key] = (int) $value;
            }
            if (is_string($default)) {
                $data[$key] = $value ?? '';
            }
        }
        if (isset($data['public_url'])) {
            $data['public_url'] = rtrim($data['public_url'], '/');
        }
        if (isset($data['group_separator'])) {
            $data['group_separator'] = match ($data['group_separator']) {
                'none' => '','space' => ' ',default => $data['group_separator']
            };
        }
        if (isset($data['featured_model'])) {
            $data['featured_model'] = (int) $data['featured_model'];
            if (! Frame::whereKey($data['featured_model'])->where('active', true)->whereHas('media', fn ($q) => $q->where('kind', 'model'))->exists()) {
                throw ValidationException::withMessages(['featured_model' => 'Choose a published variant with a 3D model.']);
            }
        }
        foreach (['featured', 'alert_recipients'] as $key) {
            if (isset($data[$key])) {
                $data[$key] = array_map('intval', $data[$key]);
            }
        }
        if (isset($data['lens_options'])) {
            foreach ($data['lens_options'] as $id => $lens) {
                $data['lens_options'][$id]['amount'] = (int) $lens['amount'];
            }
            if ($data['lens_options'][0]['id'] !== 'frame-only' || $data['lens_options'][0]['amount'] !== 0) {
                throw ValidationException::withMessages(['lens_options' => 'Keep the first lens choice as frame-only with no added charge.']);
            }
        }
        foreach (preg_split('/\R/', $data['closures'] ?? '', -1, PREG_SPLIT_NO_EMPTY) as $date) {
            if (! ($parsed = \DateTimeImmutable::createFromFormat('!Y-m-d', $date)) || $parsed->format('Y-m-d') !== $date) {
                throw ValidationException::withMessages(['closures' => 'Use a valid local date on each line in YYYY-MM-DD format.']);
            }
        }
        foreach (['accent', 'primary'] as $key) {
            if (isset($data[$key])) {
                self::checkColor($data[$key], $key);
            }
        }
        if (! $branch) {
            $merged = $data + $before;
            if ($merged['group_separator'] === $merged['decimal_separator']) {
                throw ValidationException::withMessages(['group_separator' => 'Choose different grouping and decimal separators.']);
            }
            if ($merged['postal_required'] && ! $merged['address_required']) {
                throw ValidationException::withMessages(['postal_required' => 'A postal code requires a delivery address.']);
            }
        }

        return $data;
    }

    private static function checkColor(string $hex, string $key): void
    {
        [$r,$g,$b] = array_map(function ($value) {
            $v = hexdec($value) / 255;

            return $v <= 0.04045 ? $v / 12.92 : (($v + 0.055) / 1.055) ** 2.4;
        }, str_split(substr($hex, 1), 2));
        $contrast = 1.05 / (0.05 + 0.2126 * $r + 0.7152 * $g + 0.0722 * $b);
        if ($contrast < 4.5) {
            throw ValidationException::withMessages([$key => 'Choose a darker '.$key.' color with at least 4.5 to 1 contrast against white.']);
        }
    }
}
