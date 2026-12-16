<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Models\Product;
use App\Shop\Access;
use App\Shop\Branding;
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

    public function index(): Response
    {
        $featured = Branding::details()['featured'];
        $frames = Frame::where('active', true)->with(['product', 'media'])->orderBy('id')->get();
        if ($featured) {
            $priority = array_flip($featured);
            $frames = $frames->sortBy(fn ($f) => $priority[$f->id] ?? PHP_INT_MAX)->values();
        }

        return Inertia::render('Store', ['frames' => $frames]);
    }

    public function listing(Request $r, Product $product): Response
    {
        $frame = $product->variants()->where('active', true)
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
        abort_unless($frame->active, 404);

        return $this->page($frame, false);
    }

    private function page(Frame $frame, bool $preview): Response
    {
        $frame->load('product', 'media');
        $variants = $frame->product->variants()->when(! $preview, fn ($q) => $q->where('active', true))
            ->get(['id', 'sku', 'size', 'color', 'finish', 'fit']);

        return Inertia::render('Product', [
            'frame' => $frame, 'variants' => $variants, 'preview' => $preview,
            'labels' => DB::table('catalog_fields')->pluck('label', 'key'),
            'finishes' => Frame::where('active', true)->select('color', 'finish as label')->distinct()->orderBy('label')->limit(12)->get(),
        ]);
    }
}
