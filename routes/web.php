<?php

use App\Http\Controllers\AuthController;
use Illuminate\Support\Facades\Route;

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
