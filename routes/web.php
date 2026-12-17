<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\CartController;
use App\Http\Controllers\SavedController;
use App\Http\Controllers\TestMailController;
use Illuminate\Support\Facades\Route;

Route::post('/admin/settings/test-email', TestMailController::class)
    ->middleware(['auth', 'staff', 'throttle:1,1,test-mail-']);

Route::middleware('guest')->group(function () {
    Route::inertia('/login', 'Account', ['register' => false])->name('login');
    Route::inertia('/register', 'Account', ['register' => true])->name('register');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1,login-');
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:5,1,register-');
});
Route::post('/logout', [AuthController::class, 'logout'])->middleware('auth');

require __DIR__.'/shop.php';
require __DIR__.'/admin.php';
require __DIR__.'/access.php';
require __DIR__.'/catalog.php';

require __DIR__.'/settings.php';

Route::get('/saved', [SavedController::class, 'index']);
Route::put('/saved/{frame}', [SavedController::class, 'update'])->whereNumber('frame')->middleware('throttle:90,1,saved-');
Route::put('/bag-branch', [CartController::class, 'branch']);
require __DIR__.'/discovery.php';
