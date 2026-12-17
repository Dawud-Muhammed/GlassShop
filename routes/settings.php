<?php

use App\Http\Controllers\ShopSettingsController;
use Illuminate\Support\Facades\Route;

Route::get('/shop-hero/{hash}', [ShopSettingsController::class, 'hero'])->where('hash', '[a-f0-9]{64}');
Route::get('/shop-history/logo/{hash}', [ShopSettingsController::class, 'historicalLogo'])->where('hash', '[a-f0-9]{64}')->middleware('auth');

Route::middleware(['auth', 'staff', 'throttle:90,1,settings-'])->prefix('admin/settings')->controller(ShopSettingsController::class)->group(function () {
    Route::post('revision', 'revision');
    Route::post('setup', 'setup');
    Route::get('images/{type}/{hash}', 'previewImage')->whereIn('type', ['shop-logo', 'shop-icon', 'shop-hero'])->where('hash', '[a-f0-9]{64}');
});
