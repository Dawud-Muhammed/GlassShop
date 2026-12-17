<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\DirectoryController;
use App\Http\Controllers\InventoryController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth')->group(function () {
    Route::get('/notifications', [AdminController::class, 'notifications']);
    Route::post('/notifications/read', [AdminController::class, 'read'])->middleware('throttle:60,1,inbox-');
});

Route::middleware(['auth', 'staff'])->prefix('admin')->group(function () {
    Route::get('/', [AdminController::class, 'index'])->name('admin');
    Route::get('reports', [AdminController::class, 'reports']);
    Route::get('reports/export', [AdminController::class, 'export'])->middleware('throttle:10,1,export-');
    Route::get('customers', [DirectoryController::class, 'customers']);
    Route::get('activity', [DirectoryController::class, 'audit']);
    Route::get('inventory', [InventoryController::class, 'index']);
    Route::middleware('throttle:60,1,stock-')->controller(InventoryController::class)->group(function () {
        Route::post('inventory', 'adjust');
        Route::post('suppliers', 'supplier');
        Route::post('transfers', 'requestTransfer');
        Route::post('transfers/{id}', 'transition')->whereNumber('id');
    });
});
