<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

final class CustomerOnly
{
    public function handle(Request $request, Closure $next)
    {
        abort_unless($request->user()?->role === 'customer', 403);

        return $next($request);
    }
}
