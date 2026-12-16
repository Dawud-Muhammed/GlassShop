<?php

namespace App\Shop;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

class Branding
{
    private static function settings(): Builder
    {
        return DB::table('shop_settings')->where('id', 1);
    }

    public static function details(): array
    {
        // A fresh, narrow read keeps every Inertia visit current without shipping image bytes.
        $shop = self::settings()->firstOrFail(['name', 'logo_hash', 'icon_hash', 'content']);

        return [
            'name' => $shop->name,
            'logoUrl' => $shop->logo_hash ? route('shop.logo', $shop->logo_hash, false) : null,
            'iconUrl' => $shop->icon_hash ? '/shop-icon/'.$shop->icon_hash : null,
        ] + json_decode($shop->content, true) + [
            'addresses' => '', 'contacts' => '', 'hours' => '', 'socials' => [], 'about' => '', 'contact' => '', 'policies' => '',
            'hero' => ['See the world', 'in frames that', 'feel like you'], 'featured' => [], 'featured_model' => null,
            'promotion' => '', 'collections' => [], 'pickup' => '', 'delivery' => '', 'delivery_enabled' => true,
        ];
    }

    public static function update(string $name, ?UploadedFile $logo, bool $reset, ?UploadedFile $icon = null, bool $resetIcon = false): void
    {
        $changes = ['name' => $name];
        foreach (['logo' => [$logo, $reset], 'icon' => [$icon, $resetIcon]] as $key => [$file,$clear]) {
            if ($file) {
                $bytes = $file->get();
                $changes[$key.'_hash'] = hash('sha256', $bytes);
                $changes[$key.'_mime'] = $file->getMimeType();
                $changes[$key.'_base64'] = base64_encode($bytes);
            } elseif ($clear) {
                $changes += [$key.'_hash' => null, $key.'_mime' => null, $key.'_base64' => null];
            }
        }
        self::settings()->update($changes);
    }

    /** @return array{mime: string, bytes: string} */
    public static function logo(string $hash, bool $icon = false): array
    {
        $key = $icon ? 'icon' : 'logo';
        $logo = self::settings()->where($key.'_hash', $hash)->firstOrFail([$key.'_mime as mime', $key.'_base64 as bytes']);

        return ['mime' => $logo->mime, 'bytes' => base64_decode($logo->bytes)];
    }
}
