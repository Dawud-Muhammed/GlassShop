<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="theme-color" content="#123cdc">
        <meta inertia="description" name="description" content="Explore {{ $page['props']['shop']['name'] }} frames, compare fit and request pickup or delivery.">
        <link inertia="icon" rel="icon" href="{{ $page['props']['shop']['iconUrl'] ?? $page['props']['shop']['logoUrl'] ?? '/mark.svg' }}">
        <link rel="preload" href="/fonts/dm-sans-variable.woff2" as="font" type="font/woff2" crossorigin>
        <title inertia>{{ $page['props']['shop']['name'] }}</title>
        @viteReactRefresh
        @vite('resources/js/app.tsx')
        @inertiaHead
    </head>
    <body>
        @inertia
    </body>
</html>
