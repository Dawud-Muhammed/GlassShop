@php
    // Error pages must still work when either the database or the JS bundle is unavailable.
    $setup = $setup ?? false;
    $status = $setup ? 503 : $exception->getStatusCode();
    $brand = $status < 500 ? rescue(fn () => \App\Shop\Branding::forVisitor(), null, false) : null;
    [$heading, $hint] = $setup ? ['This shop is being set up', 'Please check back later.'] : match ($status) {
        403 => ['Access restricted', 'Sign in with an account that has access to this page.'],
        404 => ['Page not found', 'This link may have changed, or the frame may no longer be available.'],
        419 => ['Your session expired', 'Return to the shop and sign in again to continue.'],
        429 => ['Please wait a moment', 'There have been too many requests. Try again in a few minutes.'],
        default => ['The shop is unavailable', 'Please try again in a moment.'],
    };
@endphp
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#101dc4">
    <link rel="icon" href="{{ $brand['logoUrl'] ?? '/mark.svg' }}">
    <title>{{ $status }} · {{ $heading }} @if($brand) · {{ $brand['name'] }} @endif</title>
    <style>
        {!! file_get_contents(resource_path('css/fonts.css')) !!}
        {!! file_get_contents(resource_path('css/tokens.css')) !!}
        body { display: grid; align-items: center; min-height: 100svh; margin: 0; background: white; color: var(--cobalt); font-family: var(--font-sans); }
        main { padding: 3rem var(--gutter); max-width: 54rem; overflow-wrap: anywhere; }
        header { display: flex; gap: .55em; align-items: center; font-size: var(--text-lg); font-weight: 800; }
        img { height: 1.6em; max-width: 3em; object-fit: contain; }
        h1 { font-size: var(--text-display); font-weight: 900; line-height: 1; letter-spacing: -.05em; margin: .5em 0 .28em; }
        h1 span { color: var(--rose); }
        p { font-size: var(--text-lg); max-width: 42ch; line-height: 1.5; }
        a { display: inline-block; border-radius: var(--radius-pill); margin-top: 1rem; padding: 1rem 1.65rem; background: var(--action); color: white; box-shadow: var(--action-rim); text-decoration: none; font-weight: 800; }
        a:hover { background: var(--rose-dark); }
        a:focus-visible { outline: var(--focus-ring); outline-offset: 4px; }
    </style>
</head>
<body>
    <main>
        <header>
            @if($brand)
                <img src="{{ $brand['logoUrl'] ?? '/mark.svg' }}" alt="">
                {{ $brand['name'] }} ·
            @endif
            {{ $status }}
        </header>
        <h1>{{ $heading }}<span>.</span></h1>
        <p>{{ $hint }}</p>
        @if($setup)
            <a href="/staff/login">Staff sign-in</a>
        @else
            <a href="/">Return to shop</a>
        @endif
    </main>
</body>
</html>
