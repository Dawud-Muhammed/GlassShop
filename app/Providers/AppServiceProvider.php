<?php

namespace App\Providers;

use App\Models\Frame;
use App\Shop\Inventory;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Frame::created([Inventory::class, 'opening']);

        // Match Vite's root-relative preload key so a lazy module cannot load
        // the entry stylesheet a second time. Keep external asset hosts intact.
        Vite::useStyleTagAttributes(function ($source, $url, $chunk, $manifest) {
            $origin = request()->getSchemeAndHttpHost();

            return $manifest && str_starts_with($url, $origin.'/build/')
                ? ['href' => substr($url, strlen($origin))] : [];
        });
    }
}
