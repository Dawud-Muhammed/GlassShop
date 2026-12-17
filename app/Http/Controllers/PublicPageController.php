<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Shop\Access;
use App\Shop\Branding;
use App\Shop\Discovery;
use App\Shop\PublicPages;
use App\Shop\Storefront;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response as Page;

final class PublicPageController extends Controller
{
    private function page(Request $request, array $page, ?string $collection = null): Page
    {
        $frames = [];
        if ($page['id'] === 'frames' || $collection !== null) {
            $number = filter_var($request->query('page', 1), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 1000000]]);
            abort_unless($number, 404);
            $results = PublicPages::products()->when($collection, fn ($q) => $q->where('collection', $collection))
                ->orderBy('id')->paginate(PublicPages::PAGE_SIZE, ['id'], 'page', $number);
            abort_if($number > $results->lastPage(), 404);
            $frames = Storefront::listings()->whereIn('product_id', $results->pluck('id'))
                ->orderBy('product_id')->orderBy('id')->get();
            Storefront::locations($frames);
            $page['page'] = $number;
            $page['last'] = $results->lastPage();
        }
        $request->attributes->set('publicPage', $page);

        return Inertia::render('Information', ['guide' => $page, 'frames' => $frames]);
    }

    public function guide(Request $request, string $section): Page
    {
        $shop = Branding::details();
        $page = PublicPages::entry($section, '/'.$section, ...PublicPages::basics($shop)[$section]);
        $page['details'] = array_filter(match ($section) {
            'contact' => ['Address' => $shop['addresses'], 'Hours' => $shop['hours'], 'Phone and email' => $shop['contacts']],
            'services','policies' => [
                'Pickup' => $shop['pickup'], 'Handover' => $shop['handover_policy'], 'Fitting' => $shop['fitting'],
                'Delivery' => $shop['delivery_enabled'] ? $shop['delivery'] : null,
                'Delivery areas' => $shop['delivery_enabled'] ? $shop['delivery_areas'] : null,
            ],
            'sizing' => [
                'Lens width and height' => 'Measure one lens at its widest and tallest points. A wider lens changes the width of the front even when the bridge stays the same.',
                'Bridge width' => 'Measure the narrowest gap between the lenses. A 19 mm bridge has 2 mm more space between the lenses than a 17 mm bridge.',
                'Temple length' => 'Measure each arm from the hinge to the tip, following the bend. A longer temple places the bend farther back.',
                'Overall frame width' => 'Compare the outside edges across the front. Rims and hinges add width, so lens and bridge dimensions alone do not give the exact width.',
            ],
            default => [],
        });
        if ($section === 'faq') {
            $page['questions'] = Discovery::published()['faq'];
        }
        if ($section === 'collections') {
            $page['collections'] = PublicPages::collections();
        }
        if ($section === 'branches' || $section === 'contact') {
            $page['branches'] = PublicPages::branches()->get();
        }
        if ($section === 'services') {
            $page['options'] = $shop['lens_options'];
        }

        return $this->page($request, $page);
    }

    public function collection(Request $request, string $slug): Page|RedirectResponse
    {
        $name = PublicPages::collections()[$slug] ?? null;
        if (! $name) {
            return $this->redirect($request);
        }

        return $this->page($request, PublicPages::collection($slug, $name) + ['parent' => 'collections'], $name);
    }

    public function branch(Request $request, int $branch): Page
    {
        $item = PublicPages::branches()->where('id', $branch)->firstOrFail();
        $shop = Branding::details($branch);
        $details = array_filter([
            'Services' => $shop['services'], 'Fitting' => $shop['fitting'], 'Planned closures' => $shop['closures'],
            'Pickup' => $item->pickup ? $shop['pickup'] : null, 'Handover' => $shop['handover_policy'],
            'Delivery' => $shop['delivery_enabled'] ? $shop['delivery'] : null, 'Local time zone' => $shop['time_zone'],
        ]);

        return $this->page($request, PublicPages::branch($item) + ['parent' => 'branches', 'branches' => [$item], 'details' => $details]);
    }

    public function redirect(Request $request): RedirectResponse
    {
        abort_if(Branding::pending(), 404);
        $state = Discovery::read();
        $source = '/'.$request->path();
        $map = collect($state['published']['redirects'] ?? [])->pluck('target', 'from')->all() + $state['aliases'];
        abort_unless(isset($map[$source]), 404);
        $path = PublicPages::directory(Branding::details())[$map[$source]]['path'] ?? null;
        abort_unless($path && $path !== $source, 404);

        if (str_starts_with($path, '/products/') && is_string($request->query('sku'))) {
            $sku = $request->query('sku');
            if (Frame::where('active', true)->where('available', true)->where('sku', $sku)->whereHas('product', fn ($q) => $q->where('slug', substr($path, 10)))->exists()) {
                $path .= '?sku='.rawurlencode($sku);
            }
        }

        return redirect(Discovery::base(Branding::details()).$path, 301);
    }

    public function robots(): Response
    {
        $shop = Branding::details();
        $settings = Discovery::published();
        $live = Discovery::live($shop);
        $search = $live && $settings['search'];
        $text = '';
        foreach (['*' => $search, 'Googlebot' => $search && $settings['google'], 'Bingbot' => $search && $settings['bing'], 'OAI-SearchBot' => $search && $settings['openai'], 'GPTBot' => $live && $settings['training']] as $bot => $enabled) {
            $text .= "User-agent: $bot\n";
            if ($enabled) {
                $text .= "Allow: /\n";
                foreach (['admin', 'account', 'login', 'register', 'forgot-password', 'reset-password', 'verify', 'orders', 'saved', 'staff', 'checkout', 'bag', 'notifications', 'storage', 'private', 'setup'] as $segment) {
                    $text .= "Disallow: /$segment\n";
                }
            } else {
                $text .= "Disallow: /\n";
            }
            $text .= "\n";
        }
        if ($search) {
            $text .= 'Sitemap: '.Discovery::base($shop)."/sitemap.xml\n";
        }

        return response($text, 200, ['Content-Type' => 'text/plain; charset=UTF-8']);
    }

    public function preview(Request $request): Response
    {
        $branch = Access::active($request->user());
        abort_unless($branch && Access::allows($request->user(), 'seo.view', $branch), 403);

        return $this->sitemap(true);
    }

    public function sitemap(bool $preview = false): Response
    {
        $shop = Branding::details();
        $settings = Discovery::published();
        $body = '<?xml version="1.0" encoding="UTF-8"?>'."\n".'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
        if ($preview || (Discovery::live($shop) && $settings['search'])) {
            $published = DB::table('audits')->whereIn('action', ['settings.publish', 'settings.update', 'content.manage', 'seo.publish'])->max('created_at');
            $pages = PublicPages::directory($shop);
            $products = collect($pages)->filter(fn ($item) => str_starts_with($item['id'], 'product-'));
            $collectionSizes = PublicPages::products()->whereNotNull('collection')->groupBy('collection')
                ->selectRaw('collection, count(*) as total')->pluck('total', 'collection');
            foreach ($pages as $page) {
                if ($settings['overrides'][$page['id']]['hidden'] ?? false) {
                    continue;
                }
                $count = match (true) {
                    $page['id'] === 'frames' => $products->count(),
                    str_starts_with($page['id'], 'collection-') => $collectionSizes[$page['heading']] ?? 0,
                    default => 0,
                };
                $last = max(1, intdiv($count + PublicPages::PAGE_SIZE - 1, PublicPages::PAGE_SIZE));
                for ($number = 1; $number <= $last; $number++) {
                    $url = Discovery::base($shop).$page['path'].($number > 1 ? '?page='.$number : '');
                    $body .= "\n<url><loc>".htmlspecialchars($url, ENT_XML1).'</loc>';
                    $updated = max(strtotime($published ?? ''), strtotime($page['updated'] ?? ''));
                    if ($updated) {
                        $body .= '<lastmod>'.gmdate(DATE_ATOM, $updated).'</lastmod>';
                    }
                    $body .= '</url>';
                }
            }
        }

        return response($body."\n</urlset>\n", 200, ['Content-Type' => 'application/xml; charset=UTF-8']);
    }
}
