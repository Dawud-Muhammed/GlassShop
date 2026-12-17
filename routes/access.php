<?php

use App\Http\Controllers\AccessController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\InvitationController;
use Illuminate\Support\Facades\Route;

Route::middleware('guest')->group(function () {
    Route::inertia('/staff/login', 'Account', ['register' => false, 'staff' => true])->name('staff.login');
    Route::post('/staff/login', [AuthController::class, 'login'])->middleware('throttle:10,1,staff-login-');
    Route::inertia('/staff/activate', 'AccessLink', ['mode' => 'activate']);
    Route::post('/staff/activate', [InvitationController::class, 'accept'])->middleware('throttle:10,1,activation-');
    Route::inertia('/forgot-password', 'AccessLink', ['mode' => 'forgot']);
    Route::inertia('/reset-password', 'AccessLink', ['mode' => 'reset']);
    Route::post('/forgot-password', [AuthController::class, 'forgot'])->middleware('throttle:5,1,forgot-');
    Route::post('/reset-password', [AuthController::class, 'reset'])->middleware('throttle:10,1,reset-');
});

Route::middleware('auth')->group(function () {
    Route::post('/account/email/send', [AuthController::class, 'sendCode'])->middleware('throttle:3,15,verification-send-');
    Route::post('/account/email/verify', [AuthController::class, 'verify'])->middleware('throttle:6,15,verification-attempt-');
    Route::get('/account', [AuthController::class, 'profile']);
    Route::post('/account/{action}', [AuthController::class, 'update'])
        ->whereIn('action', ['profile', 'password', 'sessions'])->middleware('throttle:12,1,profile-');
});

Route::middleware(['auth', 'staff', 'throttle:90,1,team-'])->prefix('admin')->group(function () {
    Route::get('/access', [AccessController::class, 'index']);
    Route::post('/switch', [AccessController::class, 'switch']);
    Route::post('/access/branches/{id?}', [AccessController::class, 'branch'])->whereNumber('id');
    Route::post('/access/roles/{id?}', [AccessController::class, 'role'])->whereNumber('id');
    Route::post('/access/team/{user}/{action}', [AccessController::class, 'team'])
        ->whereNumber('user')->whereIn('action', ['roles', 'update', 'suspend', 'reactivate', 'revoke_sessions']);
    Route::post('/access/invitations', [InvitationController::class, 'invite'])->middleware('throttle:20,1,invitations-');
    Route::post('/access/invitations/{id}/{action}', [InvitationController::class, 'change'])
        ->whereNumber('id')->whereIn('action', ['resend', 'cancel'])->middleware('throttle:30,1,invitation-changes-');
});
