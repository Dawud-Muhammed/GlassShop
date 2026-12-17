<?php

namespace App\Shop;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

final class Branding
{
    public const CONTENT = [
        'addresses' => '', 'contacts' => '', 'hours' => '', 'socials' => [], 'about' => '', 'contact' => '', 'policies' => '',
        'hero' => ['Frames for', 'every mood'], 'featured' => [], 'featured_model' => null,
        'promotion' => '', 'collections' => [], 'pickup' => '', 'delivery' => '', 'delivery_enabled' => true,
    ];

    public const BUSINESS = [
        'legal_name' => '', 'business_id' => '', 'primary' => '#101dc4', 'accent' => '#cc0b40', 'typography' => 'DM Sans',
        'footer' => '', 'size_guide' => '', 'services' => '', 'closures' => '', 'handover_policy' => '', 'fitting' => '', 'preparation' => '',
        'dimensions' => ['lens_width' => 'Lens width', 'bridge_width' => 'Bridge width', 'temple_length' => 'Temple length', 'lens_height' => 'Lens height', 'frame_width' => 'Frame width'],
        'delivery_areas' => '', 'delivery_fee' => 0, 'address_required' => true, 'postal_required' => false, 'postal_label' => 'Postal code',
        'time_zone' => 'Africa/Addis_Ababa', 'country' => 'ET', 'currency' => 'ETB', 'precision' => 2, 'dial_code' => '+251',
        'decimal_separator' => '.', 'group_separator' => ',', 'date_format' => 'd/m/Y', 'clock' => 24, 'week_start' => 1,
        'tax_label' => 'Tax', 'tax_bps' => 0, 'tax_inclusive' => true, 'rounding' => 'half_up', 'invoice_prefix' => 'INV', 'receipt_footer' => '',
        'lens_options' => [
            ['id' => 'frame-only', 'label' => 'Frame only', 'amount' => 0],
            ['id' => 'single-vision', 'label' => 'Single vision', 'amount' => 0],
            ['id' => 'blue-filter', 'label' => 'Screen filter', 'amount' => 0],
            ['id' => 'sun-rx', 'label' => 'Prescription sunglasses', 'amount' => 0],
        ], 'public_url' => '',
    ];

    public const COMMUNICATIONS = [
        'sender' => '', 'reply_to' => '', 'invite_intro' => '', 'reset_intro' => '', 'update_intro' => '',
        'customer_email' => true, 'staff_email' => true, 'alert_recipients' => [],
    ];

    public const OVERRIDES = ['time_zone', 'services', 'closures', 'pickup', 'delivery', 'handover_policy', 'fitting', 'preparation', 'delivery_enabled', 'delivery_areas'];

    public static function settings(): Builder
    {
        return DB::table('shop_settings')->where('id', 1);
    }

    // Limit application reads to published values, including on long-running queue workers.
    public static function details(?int $branch = null): array
    {
        $shop = self::settings()->selectRaw("name, logo_hash, icon_hash, content - 'history' - 'drafts' - 'discovery' - 'communications' AS content")->firstOrFail();
        $content = json_decode($shop->content, true);
        $defaults = self::CONTENT + self::BUSINESS;
        $values = Arr::only($content, array_keys($defaults)) + $defaults;
        if ($branch !== null) {
            $values = Arr::only($content['overrides'][$branch] ?? [], self::OVERRIDES) + $values;
        }
        $pending = isset($content['onboarding']);
        $prefix = $pending ? '/admin/settings/images/' : '/';

        return [
            'name' => $shop->name,
            'logoUrl' => $shop->logo_hash ? $prefix.'shop-logo/'.$shop->logo_hash : null,
            'iconUrl' => $shop->icon_hash ? $prefix.'shop-icon/'.$shop->icon_hash : null,
            'heroUrl' => isset($content['hero_hash']) ? $prefix.'shop-hero/'.$content['hero_hash'] : null,
            'public_url' => $values['public_url'] && $values['public_url'] === rtrim(config('app.url'), '/') ? $values['public_url'] : null,
            'storage_zone' => config('app.timezone'),
            'setup_pending' => $pending,
        ] + $values;
    }

    public static function forVisitor(): array
    {
        $values = self::details();
        if ($values['setup_pending'] && ! in_array(auth()->user()?->role, ['staff', 'owner'], true)) {
            return ['name' => 'Staff access', 'logoUrl' => null, 'iconUrl' => null, 'heroUrl' => null, 'setup_pending' => true,
                'storage_zone' => config('app.timezone'), 'public_url' => null] + self::CONTENT + self::BUSINESS;
        }

        return $values;
    }

    public static function mail(): array
    {
        $data = self::settings()->selectRaw("content -> 'communications' as prefs")->firstOrFail();

        return Arr::only(json_decode($data->prefs ?? '{}', true), array_keys(self::COMMUNICATIONS)) + self::COMMUNICATIONS;
    }

    public static function pending(): bool
    {
        return self::settings()->whereNotNull('content->onboarding')->exists();
    }

    public static function retain(string $bytes): string
    {
        $hash = hash('sha256', $bytes);
        $path = 'branding/'.$hash;
        $disk = Storage::disk('local');
        if (! $disk->exists($path) && ! $disk->put($path, $bytes)) {
            throw ValidationException::withMessages(['logo' => 'Image storage is unavailable. Check the private disk and try again.']);
        }

        return $hash;
    }

    public static function archived(string $hash): array
    {
        $bytes = Storage::disk('local')->get('branding/'.$hash);
        if (! $bytes || ! hash_equals($hash, hash('sha256', $bytes))) {
            throw ValidationException::withMessages(['logo' => 'The saved brand asset is missing. Restore its private file before retrying.']);
        }

        return ['mime' => getimagesizefromstring($bytes)['mime'], 'bytes' => $bytes];
    }

    /** @return array{mime:string,bytes:string} */
    public static function logo(string $hash, bool $icon = false): array
    {
        $key = $icon ? 'icon' : 'logo';
        $logo = self::settings()->whereNull('content->onboarding')->where($key.'_hash', $hash)->firstOrFail([$key.'_mime as mime', $key.'_base64 as bytes']);

        return ['mime' => $logo->mime, 'bytes' => base64_decode($logo->bytes)];
    }
}
