@php
    $guide = $props['guide'] ?? null;
    $frame = $props['frame'] ?? null;
    $home = $page['component'] === 'Store';
    $cards = \App\Shop\PublicPages::initialFrames($props['frames'] ?? [], $home ? request()->query() : [], $shop['precision']);
    if ($home) {
        $homeLast = max(1, (int) ceil($cards->count() / \App\Shop\PublicPages::HOME_PAGE_SIZE));
        $homePage = min($homeLast, max(1, request()->integer('page', 1)));
        $cards = $cards->forPage($homePage, \App\Shop\PublicPages::HOME_PAGE_SIZE);
    }
    $hero = $shop['heroUrl'];
    $lines = array_values(array_filter($shop['hero'], fn ($line) => filled($line)));
    $lineLength = max(array_map('mb_strlen', $lines));
@endphp
<header @class(['site-header', 'site-header--home site-header--clear' => $home, 'wrap' => $home && !$hero])>
    <div class="nav">
        <a class="logo" href="/">
            @if($shop['logoUrl'])
                <img src="{{ $shop['logoUrl'] }}" alt="" style="height:1em;max-width:2.6em;object-fit:contain">
            @else
                <svg viewBox="0 0 80 46" style="height:1em" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="3.4">
                    <circle cx="19" cy="24" r="14"/><circle cx="61" cy="24" r="14"/>
                    <path d="M0 23h5m28 0q7-8 14 0m28 0h5"/>
                </svg>
            @endif
            <span @class(['logo__long' => mb_strlen($shop['name']) > 16])>{{ $shop['name'] }}</span>
        </a>
        <a class="under" href="/frames">Browse frames</a>
    </div>
</header>
<main>
    @if($home)
        <section @class(['campaign', 'campaign--showroom wrap' => !$hero]) aria-labelledby="campaign-headline">
            @if($hero)
                <img class="campaign__blue" src="/hero/metallic-blue.webp" alt="" fetchpriority="high">
                <img class="campaign__model campaign__shoulder" src="{{ $hero }}" alt="">
                <div class="campaign__ring"><img src="/hero/glass-ring.webp" alt=""></div>
                <img class="campaign__model" src="{{ $hero }}" alt="{{ $shop['name'] }} campaign" fetchpriority="high">
            @else
                <picture>
                    <source media="(width < 520px), (max-aspect-ratio: 11/20)" srcset="/hero/showroom-mobile.webp" width="941" height="1672">
                    <img class="campaign__scene" src="/hero/showroom.webp" width="1672" height="941" alt="{{ $seo['tags']['og:image:alt'] }}" fetchpriority="high">
                </picture>
            @endif
            <div class="campaign__copy">
                <h1 id="campaign-headline" @class(['campaign__long' => $lineLength > 13]) @if($hero && $lineLength>14) style="transform-origin:left center;transform:scale({{ 14/$lineLength }})" @endif>
                    @foreach($lines as $line)
                        <span>{{ $loop->last ? rtrim($line,'.') : $line }}@if($loop->last)<i>.</i>@endif</span>
                    @endforeach
                </h1>
                <a class="campaign__cta" href="#collection">Shop frames
                    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg>
                </a>
            </div>
        </section>
    @endif
    <div id="collection" tabindex="-1" @class(['desk stack', 'wrap' => $home])>
        @unless($home)
            <nav class="actions" aria-label="Breadcrumb">
                @foreach($seo['breadcrumbs'] as $crumb)
                    @if($loop->last)
                        <span aria-current="page">{{ $crumb['label'] }}</span>
                    @else
                        <a class="under" href="{{ $crumb['href'] }}">{{ $crumb['label'] }}</a> /
                    @endif
                @endforeach
            </nav>
        @endunless
        @if($guide)
            <h1>{{ $guide['heading'] }}</h1>
            <p>{{ $guide['intro'] }}</p>
            @foreach($guide['details'] ?? [] as $label=>$text)
                <section class="panel stack"><h2>{{ $label }}</h2><p>{{ $text }}</p></section>
            @endforeach
            @foreach($guide['options'] ?? [] as $option)
                <p>{{ $option['label'] }} · {{ \App\Shop\Region::money($option['amount'], $shop) }}</p>
            @endforeach
            @foreach($guide['questions'] ?? [] as $item)
                <details class="panel"><summary>{{ $item['question'] }}</summary><p>{{ $item['answer'] }}</p></details>
            @endforeach
            @foreach($guide['collections'] ?? [] as $slug=>$label)
                <a class="under" href="/collections/{{ $slug }}">{{ $label }}</a>
            @endforeach
            @foreach($guide['branches'] ?? [] as $location)
                @php($branch = (array) $location)
                <section class="panel stack">
                    <h2><a href="/branches/{{ $branch['id'] }}">{{ $branch['name'] }}</a></h2>
                    <p>{{ $branch['address'] }} {{ $branch['phone'] }}</p>
                    <p>{{ $branch['hours'] }}</p>
                    <p>{{ $branch['pickup'] ? 'Pickup available' : 'Pickup unavailable' }}</p>
                </section>
            @endforeach
        @elseif($frame)
            <h1>{{ $frame['name'] }}</h1>
            <p>{{ $frame['description'] }}</p>
            <p>{{ $frame['sku'] }} · {{ $frame['finish'] }} · {{ $frame['material'] }} · {{ $frame['product']['silhouette'] }}</p>
            @foreach($frame['media'] as $photo)
                @if($photo['kind'] === 'photo')
                    <img src="/catalog-media/{{ $photo['asset'] }}" srcset="/catalog-media/{{ $photo['asset'] }}?w=480 480w, /catalog-media/{{ $photo['asset'] }}?w=960 960w" sizes="(max-width:640px) 100vw, 640px" loading="{{ $photo['cover'] ? 'eager' : 'lazy' }}" style="max-width:min(640px, 100%);height:auto" alt="{{ $photo['alt'] }}">
                @endif
            @endforeach
            <p><strong>{{ \App\Shop\Region::money($frame['price'],$shop) }}</strong> · {{ $frame['stock'] > 0 ? 'In stock' : 'Sold out' }}</p>
            <p>@unless(preg_match('/^accessor(y|ies)$/i', $frame['product']['category'] ?? ''))Additional lens work is quoted separately. @endunless<a class="under" href="/policies">Shop policies</a></p>
            <dl>
                @foreach(\App\Shop\PublicSchema::DIMENSIONS as $key=>$label)
                    @if($frame[$key] ?? null)<dt>{{ $label }}</dt><dd>{{ $frame[$key] }} mm</dd>@endif
                @endforeach
                @foreach(['Brand'=>$frame['product']['brand'],'Lens type'=>$frame['lens_type'],'Lens color'=>$frame['lens_color'],'Warranty'=>$frame['product']['warranty']] as $key=>$value)
                    @if($value)<dt>{{ $key }}</dt><dd>{{ $value }}</dd>@endif
                @endforeach
                @if(!is_null($frame['product']['prescription']))
                    <dt>Prescription compatible</dt><dd>{{ $frame['product']['prescription'] ? 'Yes' : 'No' }}</dd>
                @endif
            </dl>
            <h2>Available options</h2>
            @foreach($props['variants'] as $variant)
                <a class="under" href="/products/{{ $frame['product']['slug'] }}?sku={{ rawurlencode($variant['sku']) }}">{{ $variant['sku'] }} · {{ $variant['finish'] }} {{ $variant['size'] }}</a>
            @endforeach
        @else
            <h2>Explore frames</h2>
            @if($shop['promotion'])<p>{{ $shop['promotion'] }}</p>@endif
        @endif
        @if($home)
            <form class="actions" action="/#collection" method="get">
                <label>Search frames
                    <input type="search" name="q" maxlength="140" value="{{ is_string(request('q')) ? request('q') : '' }}">
                </label>
                <button class="btn">Search</button>
                <a class="under" href="/frames">See the whole catalogue</a>
            </form>
        @endif
        @if($cards->isNotEmpty())
            <div class="metric-grid">
                @foreach($cards as $item)
                    <article class="panel stack">
                        @foreach($item['media'] as $view)
                            @if($view['kind'] === 'photo' && $view['cover'])
                                <img loading="lazy" width="360" height="180" style="width:100%;object-fit:contain" src="/catalog-media/{{ $view['asset'] }}?w=480" alt="{{ $view['alt'] }}">
                            @endif
                        @endforeach
                        <h2><a class="under" href="/products/{{ $item['product']['slug'] }}{{ $home ? '?sku='.rawurlencode($item['sku']) : '' }}{{ $home && request()->integer('branch') > 0 ? '&branch='.request()->integer('branch') : '' }}">{{ $item['name'] }}</a></h2>
                        <p>{{ $item['finish'] }} · {{ $item['material'] }}</p>
                        <p>{{ \App\Shop\Region::money($item['price'],$shop) }} · {{ $item['stock'] > 0 ? 'In stock' : 'Sold out' }}</p>
                    </article>
                @endforeach
            </div>
        @elseif($home || isset($guide['page']))
            <p>No matching frames. <a class="under" href="/frames">Browse all frames</a></p>
        @endif
        @if($home && $homeLast > 1)
            <nav aria-label="Collection pages" class="line collection-pages">
                @if($homePage > 1)<a rel="prev" class="under" href="{{ request()->fullUrlWithQuery(['page' => $homePage - 1]) }}#collection">Previous</a>@endif
                <span>Page {{ $homePage }} of {{ $homeLast }}</span>
                @if($homePage < $homeLast)<a rel="next" class="under" href="{{ request()->fullUrlWithQuery(['page' => $homePage + 1]) }}#collection">Next</a>@endif
            </nav>
        @endif
        @if(isset($guide['page']))
            <nav aria-label="Pages" class="actions">
                @if($guide['page'] > 1)<a rel="prev" class="under" href="{{ $guide['path'] }}{{ $guide['page'] > 2 ? '?page='.($guide['page']-1) : '' }}">Previous</a>@endif
                <span>Page {{ $guide['page'] }} of {{ $guide['last'] }}</span>
                @if($guide['page'] < $guide['last'])<a rel="next" class="under" href="{{ $guide['path'] }}?page={{ $guide['page']+1 }}">Next</a>@endif
            </nav>
        @endif
    </div>
</main>
<footer @class(['site-footer', 'wrap' => $home])>
    <nav class="desk actions" aria-label="Explore">
        <div class="actions">
        @foreach(\App\Shop\PublicPages::basics($shop) as $id=>[$label])
            <a class="under" href="{{ $id==='home' ? '/' : '/'.$id }}">{{ match ($id) { 'home' => $shop['name'], 'sizing' => 'Measurements', default => $label } }}</a>
        @endforeach
        </div>
    </nav>
</footer>
