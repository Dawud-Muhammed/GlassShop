<?php

use App\Http\Middleware\CurrentSession;
use App\Http\Middleware\CustomerOnly;
use App\Http\Middleware\DiscoveryHeaders;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\SetupPrivacy;
use App\Http\Middleware\StaffOnly;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        if (getenv('APP_ENV') === 'demo') {
            $middleware->trustProxies(at: '*', headers: Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_PROTO);
        }
        $middleware->prepend(DiscoveryHeaders::class);
        $middleware->web(append: [CurrentSession::class, SetupPrivacy::class, HandleInertiaRequests::class]);
        $middleware->alias(['staff' => StaffOnly::class, 'customer' => CustomerOnly::class]);
        $middleware->redirectGuestsTo(fn (Request $r) => $r->is('admin', 'admin/*') ? '/staff/login' : '/login');
        $middleware->redirectUsersTo(fn (Request $r) => $r->user()?->role === 'customer' ? '/' : '/admin');
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontFlash(['token', 'pickup_code', 'code', 'reference', 'notes', 'account']);
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api', 'api/*') || $request->expectsJson(),
        );
    })->create();
