<?php

use App\Http\Controllers\CatalogController;
use App\Http\Controllers\CatalogMediaController;
use App\Http\Controllers\PublicPageController;
use App\Http\Controllers\ShopSettingsController;
use App\Http\Controllers\StoreController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/shop-icon/{hash}', [StoreController::class, 'icon'])->where('hash', '[0-9a-f]{64}')->withoutMiddleware('web');
Route::get('/catalog-media/{asset}', [CatalogMediaController::class, 'show'])->whereUuid('asset');
Route::get('/products/{product:slug}', [StoreController::class, 'listing'])->name('catalog.product')
    ->missing(fn (Request $request) => app(PublicPageController::class)->redirect($request));

Route::middleware(['auth', 'staff', 'throttle:90,1,catalog-'])->prefix('admin')->group(function () {
    Route::get('catalog', [CatalogController::class, 'index']);
    Route::get('catalog/preview/{frame}', [StoreController::class, 'preview']);
    Route::post('catalog/fields', [CatalogController::class, 'saveField']);
    Route::post('catalog/media/{frame}', [CatalogMediaController::class, 'save']);
    Route::post('catalog/{product}/status', [CatalogController::class, 'status']);
    Route::post('catalog/{product?}', [CatalogController::class, 'save'])->whereNumber('product');
    Route::get('settings', [ShopSettingsController::class, 'index']);
    Route::post('branding', [ShopSettingsController::class, 'branding']);
    Route::post('settings/content', [ShopSettingsController::class, 'content']);
});
