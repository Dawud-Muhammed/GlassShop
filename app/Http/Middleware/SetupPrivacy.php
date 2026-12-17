<?php

namespace App\Http\Middleware;

use App\Shop\Branding;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class SetupPrivacy
{
    public function handle(Request $request, Closure $next): Response
    {
        // Existing stores have no wizard flag. Never infer that an established shop
        // needs to be reconfigured from a missing field, logo or payment method.
        $pending = Branding::pending();
        // Sample frames can be installed before the CLI owner claim.
        $unclaimed = ! $request->user() && ! DB::table('users')->exists();
        if (! $pending && ! $unclaimed) {
            return $next($request);
        }

        if (! $request->is('staff/login', 'forgot-password', 'reset-password', 'logout', 'staff/activate', 'robots.txt')
            && ! ($request->isMethod('post') && $request->is('login'))
            && ! in_array($request->user()?->role, ['owner', 'staff'], true)) {
            return response()->view('errors.minimal', ['setup' => true], 503,
                ['Cache-Control' => 'private, no-store', 'X-Robots-Tag' => 'noindex, nofollow', 'Retry-After' => '3600']);
        }
        $response = $next($request);
        $response->headers->set('Cache-Control', 'private, no-store');
        $response->headers->set('X-Robots-Tag', 'noindex, nofollow');

        return $response;
    }
}
