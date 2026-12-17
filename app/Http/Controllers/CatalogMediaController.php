<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Models\FrameMedia;
use App\Models\Product;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\CatalogAsset;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

class CatalogMediaController extends Controller
{
    public function show(Request $r, string $asset): BinaryFileResponse
    {
        $media = FrameMedia::where('asset', $asset)->firstOrFail();
        $frame = Frame::findOrFail($media->frame_id);
        if (! $frame->active) {
            $u = $r->user();
            abort_unless($u && ($branch = Access::active($u)) && Access::allows($u, 'products.view', $branch), 404);
        }
        $file = Storage::disk('local')->path('catalog/'.$asset);
        abort_unless(is_file($file), 404);

        $width = $r->integer('w');
        if ($media->kind === 'photo' && in_array($width, [160, 480, 960], true)) {
            $file = CatalogAsset::responsive($file, $width);
        }

        return response()->file($file, [
            'Content-Type' => $media->mime, 'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; sandbox",
        ])->setPrivate()->setMaxAge($frame->active ? 300 : 0);
    }

    public function save(Request $r, Frame $frame): RedirectResponse
    {
        $branch = Access::requireBranch($r, 'media.manage');
        abort_unless(Access::allows($r->user(), 'products.view', $branch), 403);
        $data = $r->validate([
            'previous' => 'required|string|max:900',
            'media' => 'nullable|array|list|max:16',
            'media.*.id' => 'nullable|integer|min:1',
            'media.*.file' => 'nullable|file|max:20480',
            'media.*.alt' => 'required|string|max:160',
            'media.*.view' => 'required|in:front,side,rear,detail',
            'media.*.cover' => 'required|boolean',
        ]);
        $disk = Storage::disk('local');
        $written = [];
        try {
            DB::transaction(function () use ($data, $frame, $r, $branch, &$written, $disk) {
                $product = Product::lockForUpdate()->findOrFail($frame->product_id);
                if ($product->status === 'published') {
                    abort_unless(Access::allows($r->user(), 'products.publish', $branch), 403);
                }
                $existing = $frame->media()->get()->keyBy('id');
                if (($existing->pluck('asset')->join(',') ?: 'none') !== $data['previous']) {
                    throw ValidationException::withMessages(['media' => 'The gallery has changed. Reload and try again.']);
                }
                $old = $existing->pluck('asset')->all();
                $rows = [];
                foreach ($data['media'] ?? [] as $i => $entry) {
                    $asset = isset($entry['id']) ? $existing->pull($entry['id']) : null;
                    if (isset($entry['file'])) {
                        [$kind,$mime,$bytes] = CatalogAsset::prepare($entry['file']);
                        $uuid = (string) Str::uuid();
                        if (! $disk->put('catalog/'.$uuid, $bytes)) {
                            throw ValidationException::withMessages(['media' => 'The upload failed. Try again.']);
                        }
                        $written[] = 'catalog/'.$uuid;
                    } else {
                        if (! $asset) {
                            throw ValidationException::withMessages(['media' => 'Select a file for each new view.']);
                        }
                        $kind = $asset->kind;
                        $mime = $asset->mime;
                        $uuid = $asset->asset;
                    }
                    $rows[] = ['asset' => $uuid, 'kind' => $kind, 'mime' => $mime, 'alt' => $entry['alt'], 'view' => $entry['view'], 'position' => $i, 'cover' => $kind === 'photo' && $entry['cover']];
                }
                $photos = array_keys(array_filter($rows, fn ($m) => $m['kind'] === 'photo'));
                $covers = array_keys(array_filter($rows, fn ($m) => $m['cover']));
                if (count($covers) > 1) {
                    throw ValidationException::withMessages(['media' => 'Choose a single cover photo.']);
                }
                if ($photos && ! $covers) {
                    $rows[$photos[0]]['cover'] = true;
                }
                $frame->media()->delete();
                foreach ($rows as $row) {
                    $media = new FrameMedia;
                    $frame->media()->save($media->forceFill($row));
                }
                $obsolete = array_diff($old, array_column($rows, 'asset'));
                DB::afterCommit(function () use ($obsolete, $disk) {
                    foreach ($obsolete as $uuid) {
                        // Retain original bytes privately for historical references. Revocation
                        // removes their routing row. Resized copies are disposable.
                        foreach ([160, 480, 960] as $width) {
                            $disk->delete('catalog/'.$uuid.'.'.$width.'.webp');
                        }
                    }
                });
                Activity::record('media.manage', $branch, 'frame:'.$frame->id, ['assets' => count($old)], ['assets' => count($rows)]);
            });
        } catch (Throwable $e) {
            if ($written) {
                $disk->delete($written);
            }
            throw $e;
        }

        return back()->with('success', 'Gallery saved.');
    }
}
