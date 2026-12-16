<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;

final class CurrentSession
{
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();
        if ($user && ($user->suspended_at || (int) $user->session_version !== $request->session()->get('session_version', 0))) {
            Auth::logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
            Inertia::clearHistory();

            return redirect($user->role === 'customer' ? '/login' : '/staff/login')->withErrors(['email' => 'Your session ended. Sign in again.']);
        }

        if ($user) {
            Inertia::encryptHistory();
        }
        $response = $next($request);
        if ($user && ! $request->is('catalog-media/*')) {
            $response->headers->set('Cache-Control', 'private, no-store');
        }

        return $response;
    }
}
