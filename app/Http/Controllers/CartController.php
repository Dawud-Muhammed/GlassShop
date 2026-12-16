<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Shop\ShoppingBag;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class CartController extends Controller
{
    public function index(ShoppingBag $bag): Response
    {
        return Inertia::render('Bag', ['items' => $bag->items()]);
    }

    public function update(Request $request, Frame $frame, ShoppingBag $bag): RedirectResponse
    {
        $request->validate(['quantity' => ['required', 'integer', 'between:0,10']]);
        $bag->set($frame, $request->integer('quantity'));

        return back();
    }
}
