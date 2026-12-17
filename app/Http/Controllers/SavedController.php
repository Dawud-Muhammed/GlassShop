<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Shop\Favorites;
use App\Shop\Storefront;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class SavedController extends Controller
{
    public function index(Favorites $favorites): Response
    {
        $ids = $favorites->ids();
        $published = Storefront::listings()->whereKey($ids)->get()->keyBy('id');
        $frames = collect($ids)->map(fn ($id) => $published->get($id))->filter()->values();

        return Inertia::render('Saved', ['frames' => Storefront::locations($frames), 'retired' => array_values(array_diff($ids, $published->keys()->all()))]);
    }

    public function update(Request $request, Frame $frame, Favorites $favorites): RedirectResponse
    {
        $request->validate(['saved' => 'required|boolean']);
        $save = $request->boolean('saved');
        abort_if($save && ! Storefront::listings()->whereKey($frame->id)->exists(), 404);
        $favorites->change([$frame->id], $save);

        return back()->with('success', $save ? 'Saved to favorites.' : 'Removed from favorites.');
    }
}
