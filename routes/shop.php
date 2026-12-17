<?php

use App\Http\Controllers\CartController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PaymentSettingsController;
use App\Http\Controllers\StoreController;
use Illuminate\Support\Facades\Route;

Route::get('/', [StoreController::class, 'index'])->name('store');
// Content-addressed public images never need a session or cookies.
Route::get('/shop-logo/{hash}', [StoreController::class, 'logo'])
    ->where('hash', '[0-9a-f]{64}')->withoutMiddleware('web')->name('shop.logo');
Route::get('/frames/{frame}', [StoreController::class, 'show'])->whereNumber('frame')->name('product');
Route::get('/bag', [CartController::class, 'index'])->name('bag');
Route::put('/bag/{frame}', [CartController::class, 'update'])->whereNumber('frame')->name('bag.update');

Route::middleware(['auth', 'customer'])->controller(OrderController::class)->group(function () {
    Route::get('/checkout', 'checkout')->name('checkout');
    Route::post('/orders', 'store')->middleware('throttle:20,1,checkout-')->name('orders.store');
    Route::get('/orders', 'index')->name('orders.index');
    Route::post('/orders/{order}/{action}', 'customerAction')->middleware('throttle:30,1,shop-actions-');
});

Route::middleware(['auth', 'staff'])->prefix('admin')->group(function () {
    Route::get('/orders', [OrderController::class, 'staff']);
    Route::post('/orders/{order}/{action}', [OrderController::class, 'staffAction'])->middleware('throttle:30,1,desk-actions-');
    Route::get('/payments', [PaymentSettingsController::class, 'index']);
    Route::post('/payments', [PaymentSettingsController::class, 'save'])->middleware('throttle:20,1,destinations-');
});

Route::middleware(['auth', 'throttle:30,1,downloads-'])->controller(OrderController::class)->group(function () {
    Route::get('/orders/{order}/prescription', 'prescription')->name('orders.prescription');
    Route::get('/orders/{order}/files/{type}/{id}', 'file')->whereNumber('id');
    Route::get('/orders/{order}/invoice', 'invoice');
    Route::get('/orders/{order}/receipts/{id}', 'receipt')->whereNumber('id');
});
