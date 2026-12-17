<!doctype html>
<html lang="en">
    @php
        $props = $page['props'];
        $shop = $props['shop'];
        $seo = $props['discovery'] ?? null;
    @endphp
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="theme-color" content="{{ $shop['primary'] ?? '#101dc4' }}">
        <link inertia="icon" rel="icon" href="{{ $shop['iconUrl'] ?? $shop['logoUrl'] ?? '/mark.svg' }}">
        <link rel="preload" href="/fonts/dm-sans-variable.woff2" as="font" type="font/woff2" crossorigin>
        @if($page['component'] === 'Store')
            @if($shop['heroUrl'])
                <link rel="preload" href="{{ $shop['heroUrl'] }}" as="image" fetchpriority="high">
            @else
                <link rel="preload" href="/hero/showroom-mobile.webp" media="(width < 520px), (max-aspect-ratio: 11/20)" as="image" fetchpriority="high">
                <link rel="preload" href="/hero/showroom.webp" media="(min-width: 520px) and (aspect-ratio > 11/20)" as="image" fetchpriority="high">
            @endif
        @endif
        <title inertia>{{ $seo['title'] ?? $shop['name'] }}</title>
        @if($seo)
            <link inertia="canonical" rel="canonical" href="{{ $seo['canonical'] }}">
            @foreach($seo['tags'] as $key => $value)
                <meta inertia="{{ $key }}" {{ str_starts_with($key,'og:') || str_starts_with($key,'product:') ? 'property' : 'name' }}="{{ $key }}" content="{{ $value }}">
            @endforeach
            <script inertia="schema" type="application/ld+json">{!! json_encode($seo['graph'],JSON_HEX_TAG|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR) !!}</script>
        @else
            <meta inertia="robots" name="robots" content="noindex, nofollow">
        @endif
        <style>
            html:root { --cobalt: {{ preg_match('/^#[a-f0-9]{6}$/i', $shop['primary']) ? $shop['primary'] : '#101dc4' }}; --rose: {{ preg_match('/^#[a-f0-9]{6}$/i', $shop['accent']) ? $shop['accent'] : '#cc0b40' }}; }
        </style>
        @viteReactRefresh
        @vite('resources/js/app.tsx')
        @inertiaHead
    </head>
    <body>
        {{-- Keep public content usable until the Inertia application mounts, including when JS is unavailable. --}}
        @if($seo && !isset($__inertiaSsrResponse))
            @if(config('inertia.use_script_element_for_initial_page'))
                <script data-page="app" type="application/json">{!! json_encode($page, JSON_HEX_TAG) !!}</script>
                <div id="app">
            @else
                <div id="app" data-page="{{ json_encode($page) }}">
            @endif
                    @include('public-content')
                </div>
        @else
            @inertia
        @endif
    </body>
</html>
