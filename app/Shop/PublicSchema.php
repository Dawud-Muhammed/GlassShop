<?php

namespace App\Shop;

use App\Models\Frame;
use App\Models\Product;

final class PublicSchema
{
    public const DIMENSIONS = [
        'lens_width' => 'Lens width', 'lens_height' => 'Lens height', 'bridge_width' => 'Bridge width',
        'temple_length' => 'Temple length', 'frame_width' => 'Frame width',
    ];

    public function __construct(private readonly array $shop, private readonly string $base) {}

    public function organization(): array
    {
        return array_filter([
            '@type' => 'Organization', '@id' => $this->base.'/#shop', 'url' => $this->base.'/',
            'name' => $this->shop['name'], 'legalName' => $this->shop['legal_name'] ?? null,
            'logo' => $this->shop['logoUrl'] ? $this->base.$this->shop['logoUrl'] : null,
            'sameAs' => $this->shop['socials'],
        ]);
    }

    public function branch(object $branch): array
    {
        $path = $this->base.'/branches/'.$branch->id;

        return array_filter([
            '@type' => 'Optician', '@id' => $path.'#branch', 'url' => $path,
            'name' => $branch->name, 'address' => $branch->address, 'telephone' => $branch->phone,
            'openingHours' => $branch->hours, 'parentOrganization' => ['@id' => $this->base.'/#shop'],
        ]);
    }

    public function service(array $page): array
    {
        return [
            '@type' => 'Service', 'name' => $page['heading'], 'description' => $page['intro'],
            'url' => $this->base.$page['path'], 'provider' => ['@id' => $this->base.'/#shop'],
        ];
    }

    public function breadcrumbs(array $breadcrumbs): array
    {
        $items = [];
        foreach ($breadcrumbs as $crumb) {
            $items[] = ['@type' => 'ListItem', 'position' => count($items) + 1, 'name' => $crumb['label'], 'item' => $this->base.$crumb['href']];
        }

        return ['@type' => 'BreadcrumbList', 'itemListElement' => $items];
    }

    public static function photo(Frame $frame): ?array
    {
        $photos = $frame->media->where('kind', 'photo');
        $photo = $photos->firstWhere('cover', true) ?? $photos->first();

        return $photo ? ['src' => '/catalog-media/'.$photo->asset, 'alt' => $photo->alt ?: $frame->name.' · '.$frame->finish] : null;
    }

    public function product(Product $product, iterable $variants): array
    {
        $url = $this->base.'/products/'.$product->slug;
        $common = array_filter([
            'name' => $product->name, 'description' => $product->description, 'material' => $product->material,
            'category' => $product->category, 'brand' => $product->brand ? ['@type' => 'Brand', 'name' => $product->brand] : null,
            'manufacturer' => $product->manufacturer ? ['@type' => 'Organization', 'name' => $product->manufacturer] : null,
        ]);
        $items = [];
        foreach ($variants as $variant) {
            $link = $url.'?sku='.rawurlencode($variant->sku);
            $attributes = [];
            foreach (self::DIMENSIONS as $key => $label) {
                if ($variant->$key) {
                    $attributes[] = ['@type' => 'PropertyValue', 'name' => $label, 'value' => $variant->$key, 'unitCode' => 'MMT', 'unitText' => 'mm'];
                }
            }
            foreach (['Lens type' => $variant->lens_type, 'Lens color' => $variant->lens_color, 'Fit' => $variant->fit_note, 'Shape' => $product->silhouette, 'Warranty' => $product->warranty, 'Prescription compatible' => is_null($product->prescription) ? null : ($product->prescription ? 'Yes' : 'No')] as $label => $value) {
                if ($value) {
                    $attributes[] = ['@type' => 'PropertyValue', 'name' => $label, 'value' => $value];
                }
            }
            $items[] = $common + array_filter([
                '@type' => 'Product', 'sku' => $variant->sku, 'url' => $link, 'color' => $variant->color_name ?: $variant->finish,
                'size' => $variant->size ?: ($variant->lens_width ? $variant->lens_width.' mm' : null),
                'image' => $variant->media->where('kind', 'photo')->sortByDesc('cover')->map(fn ($photo) => $this->base.'/catalog-media/'.$photo->asset)->values()->all(),
                'additionalProperty' => $attributes,
                'offers' => [
                    '@type' => 'Offer', 'url' => $link, 'priceCurrency' => $this->shop['currency'],
                    'price' => Region::decimal($variant->price, $this->shop),
                    'availability' => 'https://schema.org/'.($variant->stock > 0 ? 'InStock' : 'OutOfStock'),
                    'seller' => ['@id' => $this->base.'/#shop'],
                    'description' => 'Listed variant price. Additional work is quoted separately. See shop policies.',
                    'subjectOf' => ['@type' => 'WebPage', 'url' => $this->base.'/policies'],
                ],
            ]);
        }
        if (count($items) === 1) {
            return $items[0];
        }
        $varies = [];
        foreach (['color', 'size', 'material'] as $property) {
            if (count(array_unique(array_column($items, $property))) > 1) {
                $varies[] = 'https://schema.org/'.$property;
            }
        }

        return $common + array_filter([
            '@type' => 'ProductGroup', 'productGroupID' => (string) $product->id, 'url' => $url,
            'variesBy' => $varies, 'hasVariant' => $items,
        ]);
    }
}
