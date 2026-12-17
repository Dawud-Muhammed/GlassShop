<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class DiscoveryHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        // Inertia pages may include session state. Even a public URL must not populate a shared cache.
        if (! $response->isSuccessful() || ! $request->attributes->get('indexable')) {
            $response->headers->set('X-Robots-Tag', 'noindex, noarchive');
        }
        $response->headers->set('Referrer-Policy', 'same-origin');
        if (! ($request->is('catalog-media/*', 'shop-icon/*', 'shop-logo/*', 'shop-hero/*') && $response->getMaxAge() > 0)) {
            $response->headers->set('Cache-Control', 'private, no-store');
        }

        return $response;
    }
}
