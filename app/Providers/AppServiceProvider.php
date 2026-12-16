<?php

namespace App\Providers;

use App\Models\Frame;
use App\Shop\Inventory;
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
    }
}
