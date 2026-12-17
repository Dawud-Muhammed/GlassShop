<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Models\Product;
use App\Shop\Access;
use App\Shop\Branding;
use App\Shop\Storefront;
use Illuminate\Http\Request;
use Illuminate\Http\Response as ImageResponse;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class StoreController extends Controller
{
    public function icon(string $hash): ImageResponse
    {
        return $this->logo($hash, true);
    }

    public function logo(string $hash, bool $icon = false): ImageResponse
    {
        $logo = Branding::logo($hash, $icon);

        return response($logo['bytes'], 200, [
            'Content-Type' => $logo['mime'],
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'public, max-age=31536000, immutable',
        ]);
    }

    public function index(Request $request): Response
    {
        $frames = function () {
            $featured = Branding::details()['featured'];
            $frames = Storefront::locations(Storefront::listings()->orderBy('id')->get());
            if ($featured) {
                $priority = array_flip($featured);
                $frames = $frames->sortBy(fn ($f) => $priority[$f->id] ?? PHP_INT_MAX)->values();
            }

            return $frames;
        };

        // Only a rejected bag change needs a fresh price and stock snapshot.
        $errors = $request->session()->get('errors');

        return Inertia::render('Store', [
            'frames' => $errors?->hasAny(['quantity', 'branch_id']) ? Inertia::always($frames) : $frames,
        ]);
    }

    public function listing(Request $r, Product $product): Response
    {
        abort_unless($product->status === 'published', 404);
        $frame = $product->variants()->where('active', true)->where('available', true)
            ->when($r->filled('sku'), fn ($q) => $q->where('sku', $r->string('sku')->toString()))->firstOrFail();

        return $this->show($frame);
    }

    public function preview(Request $r, Frame $frame): Response
    {
        $branch = Access::active($r->user());
        abort_unless($branch && Access::allows($r->user(), 'products.view', $branch), 403);
        if (Access::allows($r->user(), 'inventory.view', $branch)) {
            $frame->stock = (int) DB::table('stock_levels')->where('branch_id', $branch)->where('frame_id', $frame->id)->value('available');
        } else {
            $frame->makeHidden('stock');
        }

        return $this->page($frame, true);
    }

    public function show(Frame $frame): Response
    {
        abort_unless($frame->active && $frame->available && $frame->product->status === 'published', 404);

        return $this->page($frame, false);
    }

    private function page(Frame $frame, bool $preview): Response
    {
        $frame->loadMissing('product', 'media');
        $fields = ['id', 'sku', 'size', 'color', 'finish', 'fit'];
        $variants = $frame->product->variants()
            ->when(! $preview, fn ($q) => $q->where('active', true)->where('available', true))
            ->get($preview ? $fields : [...$fields, 'stock']);
        if (! $preview) {
            // Resolve all choices together. Editors' previews never expose other branches' stock.
            Storefront::locations($variants);
            $frame->locations = $variants->firstWhere('id', $frame->id)?->locations ?? [];
        }

        return Inertia::render('Product', [
            'frame' => $frame, 'variants' => $variants, 'preview' => $preview,
            'labels' => DB::table('catalog_fields')->pluck('label', 'key'),
            'finishes' => Frame::where('active', true)->where('available', true)
                ->whereHas('product', fn ($q) => $q->where('status', 'published'))->select('color', 'finish as label')->distinct()->orderBy('label')->limit(12)->get(),
        ]);
    }
}
