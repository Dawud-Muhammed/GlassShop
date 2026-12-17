<?php

namespace App\Shop;

use App\Models\Frame;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Discovery
{
    /** Never share this structure with the storefront. Its draft and redirect list are private. */
    public static function read(bool $lock = false): array
    {
        $json = DB::table('shop_settings')->where('id', 1)->when($lock, fn ($q) => $q->lockForUpdate())->value('content->discovery');

        return json_decode($json ?? '{}', true, flags: JSON_THROW_ON_ERROR) + ['revision' => 0, 'aliases' => [], 'published' => []];
    }

    public static function published(): array
    {
        $json = DB::table('shop_settings')->where('id', 1)->value('content->discovery->published');

        return self::config(json_decode($json ?? '{}', true, flags: JSON_THROW_ON_ERROR));
    }

    public static function write(array $state): void
    {
        $state['revision']++;
        DB::table('shop_settings')->where('id', 1)->update(['content->discovery' => $state]);
    }

    /** Called under the product edit transaction. Resolve aliases by ID, never by a chain of old slugs. */
    public static function renamed(int $productId, ?string $oldSlug): void
    {
        if (! $oldSlug) {
            return;
        }
        $state = self::read(true);
        $state['aliases']['/products/'.$oldSlug] = 'product-'.$productId;
        self::write($state);
    }

    public static function config(array $saved): array
    {
        return $saved + [
            'suffix' => null, 'description' => null,
            'search' => false, 'google' => true, 'bing' => true, 'openai' => true, 'training' => false,
            'googleVerification' => null, 'bingVerification' => null, 'analytics' => null,
            'overrides' => [], 'redirects' => [], 'faq' => PublicPages::questions(),
        ];
    }

    public static function base(array $shop): string
    {
        // The configured origin, never the request Host or a user-supplied redirect target.
        return rtrim($shop['public_url'] ?: config('app.url'), '/');
    }

    public static function live(array $shop): bool
    {
        $url = self::base($shop);
        $host = parse_url($url, PHP_URL_HOST);

        return app()->environment('production')
            && ! ($shop['setup_pending'] ?? false)
            && str_starts_with($url, 'https://')
            && $url === rtrim((string) ($shop['public_url'] ?? ''), '/')
            && is_string($host) && str_contains($host, '.')
            && ! filter_var($host, FILTER_VALIDATE_IP)
            && ! Str::endsWith($host, ['.local', '.localhost', '.test', '.invalid']);
    }

    public static function snippet(array $shop, array $settings, array $page, ?array $photo = null): array
    {
        $override = $settings['overrides'][$page['id']] ?? [];
        $fallbackTitle = $page['heading'].' · '.($settings['suffix'] ?: $shop['name']);
        $fallbackDescription = Str::limit(Str::squish($page['id'] === 'home' && $settings['description'] ? $settings['description'] : $page['intro']), 180);
        $title = ($override['title'] ?? null) ?: $fallbackTitle;
        $description = ($override['description'] ?? null) ?: $fallbackDescription;
        $photo ??= $shop['logoUrl'] ? ['src' => $shop['logoUrl'], 'alt' => $shop['name']] : null;
        if ($page['id'] === 'home') {
            $photo = ['src' => $shop['heroUrl'] ?? '/hero/showroom.webp', 'alt' => $shop['heroUrl'] ? $shop['name'] : 'Two people wearing round glasses and sunglasses choosing frames together at a white display counter'];
        }
        $canonical = self::base($shop).$page['path'];

        return compact('title', 'description', 'fallbackTitle', 'fallbackDescription', 'canonical', 'photo') + ['hidden' => (bool) ($override['hidden'] ?? false)];
    }

    public function current(Request $request): ?array
    {
        if (! $request->routeIs('store', 'catalog.product', 'product', 'discover.*')) {
            return null;
        }
        $shop = Branding::details();
        if ($shop['setup_pending']) {
            return null;
        }
        $config = self::published();
        $base = self::base($shop);
        $schema = new PublicSchema($shop, $base);
        $graph = [$schema->organization()];
        $basics = PublicPages::basics($shop);
        $crumbs = [['label' => 'Home', 'href' => '/']];
        $photo = $offer = null;
        $page = $request->attributes->get('publicPage');
        if ($request->routeIs('store')) {
            $page = PublicPages::entry('home', '/', ...$basics['home']);
        } elseif ($request->routeIs('product', 'catalog.product')) {
            $model = $request->route('product') ?? $request->route('frame')?->product;
            if (! $model || $model->status !== 'published') {
                return null;
            }
            $variants = $model->variants()->where('active', true)->where('available', true)->with('media')->get();
            $selected = $request->route('frame') ?? ($request->filled('sku') ? $variants->firstWhere('sku', $request->query('sku')) : $variants->first());
            if (! $selected instanceof Frame || ! $selected->active) {
                return null;
            }
            $page = PublicPages::product($model);
            $crumbs[] = ['label' => $basics['frames'][0], 'href' => '/frames'];
            $graph[] = $schema->product($model, $variants);
            $photo = PublicSchema::photo($selected);
            $offer = [
                'product:price:amount' => Region::decimal($selected->price, $shop),
                'product:price:currency' => $shop['currency'],
                'product:availability' => $selected->stock > 0 ? 'in stock' : 'out of stock',
            ];
        } elseif ($page) {
            if (isset($page['parent'])) {
                $parent = $page['parent'];
                $crumbs[] = ['label' => $basics[$parent][0], 'href' => '/'.$parent];
            }
            if ($page['id'] === 'services') {
                $graph[] = $schema->service($page);
            }
            foreach ($page['branches'] ?? [] as $branch) {
                $graph[] = $schema->branch($branch);
            }
        } else {
            return null;
        }

        $pageNumber = $page['page'] ?? 1;
        $meta = self::snippet($shop, $config, $page, $photo);
        if ($pageNumber > 1) {
            $meta['title'] .= ' · Page '.$pageNumber;
            $meta['description'] .= ' Page '.$pageNumber.'.';
            $meta['canonical'] .= '?page='.$pageNumber;
        }
        if ($page['id'] !== 'home') {
            $crumbs[] = ['label' => $page['heading'], 'href' => substr($meta['canonical'], strlen($base))];
            $graph[] = $schema->breadcrumbs($crumbs);
        }

        $live = self::live($shop);
        $index = $live && $config['search'] && ! $meta['hidden']
            && $request->getSchemeAndHttpHost().$request->getRequestUri() === $meta['canonical'];
        $request->attributes->set('indexable', $index);
        $tags = [
            'description' => $meta['description'], 'robots' => $index ? 'index, follow' : 'noindex, follow',
            'og:type' => $offer ? 'product' : 'website', 'og:title' => $meta['title'],
            'og:description' => $meta['description'], 'og:url' => $meta['canonical'], 'og:site_name' => $shop['name'],
            'twitter:card' => $meta['photo'] ? 'summary_large_image' : 'summary',
            'twitter:title' => $meta['title'], 'twitter:description' => $meta['description'],
        ] + ($offer ?? []);
        if ($meta['photo']) {
            $tags['og:image'] = $tags['twitter:image'] = $base.$meta['photo']['src'];
            $tags['og:image:alt'] = $tags['twitter:image:alt'] = $meta['photo']['alt'];
        }
        if ($live && $page['id'] === 'home') {
            if ($config['googleVerification']) {
                $tags['google-site-verification'] = $config['googleVerification'];
            }
            if ($config['bingVerification']) {
                $tags['msvalidate.01'] = $config['bingVerification'];
            }
        }

        return [
            'title' => $meta['title'], 'canonical' => $meta['canonical'], 'tags' => $tags, 'breadcrumbs' => $crumbs,
            'homeIndexable' => $page['id'] === 'home' && $live && $config['search'] && ! $meta['hidden'],
            'graph' => ['@context' => 'https://schema.org', '@graph' => $graph],
        ];
    }
}
