<?php

namespace App\Shop;

use App\Models\Product;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class PublicPages
{
    public const PAGE_SIZE = 12;

    public const HOME_PAGE_SIZE = 24;

    public const SECTIONS = ['frames', 'collections', 'branches', 'about', 'contact', 'policies', 'sizing', 'services', 'faq'];

    public static function products(): Builder
    {
        return Product::query()->where('status', 'published')
            ->whereHas('variants', fn ($q) => $q->where('active', true)->where('available', true));
    }

    /** Apply the storefront's URL filters to the initial, script-independent catalogue. */
    public static function initialFrames(array $frames, array $query, int $precision): Collection
    {
        $cards = collect($frames);
        if (! $query) {
            return self::visibleChoices($cards);
        }
        $query = array_filter($query, fn ($value) => is_string($value) && $value !== '');
        $term = mb_strtolower(trim($query['q'] ?? ''));
        $unit = 10 ** $precision;
        $cards = $cards->filter(function ($frame) use ($query, $term, $unit) {
            $product = $frame['product'];
            $filters = [
                'collection' => $product['collection'], 'shape' => $product['silhouette'], 'material' => $frame['material'],
                'color' => $frame['color_name'] ?: $frame['finish'], 'size' => (string) ($frame['size'] ?: $frame['lens_width']),
            ];
            foreach ($filters as $key => $value) {
                if (isset($query[$key]) && $query[$key] !== $value) {
                    return false;
                }
            }
            if (isset($query['branch']) && ! collect($frame['locations'])->contains('id', $query['branch'])) {
                return false;
            }
            if (in_array($query['kind'] ?? '', ['optical', 'sun'], true) && $frame['sun'] !== ($query['kind'] === 'sun')) {
                return false;
            }
            if (isset($query['width'])) {
                if (preg_match('/^accessor(y|ies)$/i', $product['category'] ?? '')) {
                    return false;
                }
                $width = $frame['frame_width'] ?: (2 * $frame['lens_width'] + $frame['bridge_width'] + 16);
                if ($query['width'] !== ($width <= 133 ? 'narrow' : ($width >= 143 ? 'wide' : 'medium'))) {
                    return false;
                }
            }
            $price = $frame['price'];
            $matches = match ($query['price'] ?? '') {
                'under-3000' => $price < 3000 * $unit,
                '3000-4000' => $price >= 3000 * $unit && $price <= 4000 * $unit,
                'over-4000' => $price > 4000 * $unit,
                default => true,
            };
            $text = implode(' ', [$frame['name'], $frame['sku'], $product['slug'], $product['manufacturer'], $frame['fit_note'],
                ...array_values($product['specifications'] ?? []), $frame['finish'], $product['silhouette'], $frame['material'],
                $product['brand'], $product['category'], $product['collection'], $frame['size'], $frame['color_name']]);

            return $matches && ($term === '' || str_contains(mb_strtolower($text), $term));
        });
        if (in_array($query['sort'] ?? '', ['asc', 'desc'], true)) {
            $cards = $cards->sortBy('price', SORT_NUMERIC, $query['sort'] === 'desc');
        }

        return self::visibleChoices($cards);
    }

    /** Keep product order while matching the hydrated card's default finish. */
    private static function visibleChoices(Collection $cards): Collection
    {
        return $cards->groupBy('product_id')->map(
            fn ($variants) => $variants->firstWhere('stock', '>', 0) ?? $variants->first()
        )->values();
    }

    public static function branches()
    {
        return DB::table('branches')->where('active', true)->orderBy('name')
            ->select('id', 'name', 'address', 'phone', 'hours', 'pickup', 'updated_at');
    }

    public static function collections(): array
    {
        $items = [];
        foreach (self::products()->whereNotNull('collection')->distinct()->orderBy('collection')->pluck('collection') as $name) {
            // Catalogue labels can contain Unicode or punctuation and have no separate record ID.
            $slug = Str::slug($name) ?: 'collection';
            $items[$slug.'-'.substr(hash('sha256', $name), 0, 8)] = $name;
        }

        return $items;
    }

    public static function questions(): array
    {
        return [
            ['question' => 'How do I compare two frame sizes?', 'answer' => 'On a frame marked 51–18–145, each lens is 51 mm wide, the bridge between the lenses is 18 mm wide, and each temple is 145 mm long. Compare these with a pair you wear comfortably. Overall frame width also includes the rims and hinges.'],
            ['question' => 'Does the material change the fit?', 'answer' => 'Two pairs with the same lens width can have different bridge designs and rim thicknesses. Compare the listed material, measurements and fit notes. Ask the branch about adjustments before ordering.'],
            ['question' => 'Which lenses are included?', 'answer' => 'Check the lens type and color on the selected variant. For prescription lenses, check compatibility and ask the branch what is included in the listed price. Additional lens work can change your quote.'],
            ['question' => 'How do I share a prescription privately?', 'answer' => 'Sign in and use the optional prescription upload at checkout. For corrections, open your order and use its prescription section. Keep these files separate from payment evidence.'],
            ['question' => 'What can change the total?', 'answer' => 'Lens work, accessories and delivery can affect the total. Review any revised quote on your order before paying. You can approve it, ask for a correction or decline.'],
            ['question' => 'When can I visit for a fitting?', 'answer' => 'Check the branch page for opening hours and contact the shop to arrange a fitting. Hours and available services can differ by location.'],
            ['question' => 'How does handover work?', 'answer' => 'Wait for the ready notice. Bring your collection code to the responsible branch. When the shop arranges delivery, the handover records collection by the authorized representative.'],
            ['question' => 'What if I need a return or warranty review?', 'answer' => 'Check the product warranty and the policies you accepted. Use your order page to request cancellation or a refund. Contact the shop to arrange return and inspection of a collected pair.'],
        ];
    }

    public static function basics(array $shop): array
    {
        $name = $shop['name'];

        return [
            'home' => ['Eyeglasses & sunglasses', $shop['promotion'] ?: "Explore $name frames, compare measurements and request a pair at your preferred branch."],
            'frames' => ['All frames', "Compare styles, finishes, sizes, prices and availability at $name."],
            'collections' => ['Frame collections', "Browse the collections at $name and compare available models."],
            'branches' => ['Our branches', "Find a $name branch and check its opening hours and pickup options."],
            'about' => ['About', $shop['about'] ?: "At $name you can compare frame sizes, choose a finish and request an order for review by your preferred branch."],
            'contact' => ['Contact us', $shop['contact'] ?: "Contact $name about choosing a frame, arranging a fitting or collecting your order."],
            'policies' => ['Shop policies', $shop['policies'] ?: 'Review the final quote before paying. You can request cancellation or a refund from your order page. Contact the shop for eligibility and return terms.'],
            'sizing' => ['Find your size', $shop['size_guide'] ?: 'Compare your current pair with the product measurements in millimeters. Frame measurements describe the physical fit and are separate from your prescription.'],
            'services' => ['Fitting & collection', $shop['services'] ?: 'Ask your branch about fitting arrangements and lens options before ordering. Choose an eligible location at checkout and wait for a ready notice before collection.'],
            'faq' => ['Frequently asked questions', 'Find answers about frame fit, included lenses, private uploads, quotes, pickup and returns.'],
        ];
    }

    public static function entry(string $id, string $path, string $heading, string $intro, ?string $updated = null): array
    {
        return compact('id', 'path', 'heading', 'intro', 'updated');
    }

    public static function product(Product $product): array
    {
        return self::entry("product-$product->id", '/products/'.$product->slug, $product->name, $product->description, $product->updated_at?->toAtomString());
    }

    public static function branch(object $item): array
    {
        return self::entry("branch-$item->id", '/branches/'.$item->id, $item->name, implode(' · ', array_filter([$item->address, $item->hours, $item->phone])) ?: "Contact the shop for information about $item->name.", $item->updated_at);
    }

    public static function collection(string $slug, string $name): array
    {
        return self::entry("collection-$slug", '/collections/'.$slug, $name, "Explore available finishes, sizes and prices in the $name collection.");
    }

    /** Stable identifiers keep manual snippets and redirect targets attached across slug changes. */
    public static function directory(array $shop, bool $editor = false): array
    {
        $pages = [];
        foreach (self::basics($shop) as $id => [$heading,$intro]) {
            $pages[$id] = self::entry($id, $id === 'home' ? '/' : '/'.$id, $heading, $intro);
        }
        foreach (self::branches()->get() as $branch) {
            $pages['branch-'.$branch->id] = self::branch($branch);
        }
        foreach (self::collections() as $slug => $collection) {
            $pages['collection-'.$slug] = self::collection($slug, $collection);
        }

        $products = self::products()->orderBy('name')->when($editor, fn ($q) => $q->with(['variants' => fn ($q) => $q->where('active', true)->where('available', true)->with('media')]))->get();
        foreach ($products as $product) {
            $pages['product-'.$product->id] = self::product($product) + ($editor ? ['model' => $product] : []);
        }

        return $pages;
    }
}
