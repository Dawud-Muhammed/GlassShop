<?php

namespace App\Http\Middleware;

use App\Shop\Access;
use Closure;
use Illuminate\Http\Request;

final class StaffOnly
{
    public function handle(Request $request, Closure $next)
    {
        abort_unless($request->user() && Access::branches($request->user()), 403);

        return $next($request);
    }
}
