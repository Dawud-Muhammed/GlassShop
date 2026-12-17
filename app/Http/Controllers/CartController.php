<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Shop\ShoppingBag;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class CartController extends Controller
{
    public function index(ShoppingBag $bag): Response
    {
        return Inertia::render('Bag', ['items' => $bag->summary(), 'branches' => DB::table('branches')->where('active', true)->where('pickup', true)->orderBy('name')->get(['id', 'name'])]);
    }

    public function branch(Request $request): RedirectResponse
    {
        $request->validate(['branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('active', true)->where('pickup', true)]]);
        $request->session()->put('preferred_branch', $request->integer('branch_id') ?: null);
        $request->session()->forget('checkout');

        return back();
    }

    public function update(Request $request, Frame $frame, ShoppingBag $bag): RedirectResponse
    {
        $request->validate([
            'quantity' => ['required', 'integer', 'between:0,10'],
            'expected_price' => 'sometimes|integer', 'replace' => 'sometimes|integer',
            'branch_id' => 'sometimes|integer|min:1',
        ]);
        $quantity = $request->integer('quantity');
        $old = $request->integer('replace');
        $units = $request->session()->get('bag', []);
        if ($old) {
            if ($old === $frame->id || ! $quantity || ($units[$old] ?? 0) !== $quantity || ! Frame::whereKey($old)->where('product_id', $frame->product_id)->exists()) {
                throw ValidationException::withMessages(['quantity' => 'This item changed. Refresh your bag and choose the variant again.']);
            }
            $quantity += $units[$frame->id] ?? 0;
            if ($quantity > 10) {
                throw ValidationException::withMessages(['quantity' => 'This change exceeds the ten-item limit per variant.']);
            }
        }
        if ($quantity && $request->has('expected_price') && $frame->price !== $request->integer('expected_price')) {
            throw ValidationException::withMessages(['quantity' => 'The price changed. Review the updated price and retry.']);
        }
        $branch = $request->integer('branch_id');
        if ($quantity && $branch && ! DB::table('stock_levels as s')
            ->join('branches as b', 'b.id', 's.branch_id')
            ->where(['s.frame_id' => $frame->id, 'b.id' => $branch, 'b.active' => true, 'b.pickup' => true])
            ->where('s.available', '>=', $quantity)->exists()) {
            throw ValidationException::withMessages(['branch_id' => 'This quantity is unavailable at the selected branch. Choose another branch or review your bag.']);
        }
        $bag->set($frame, $quantity);
        if ($quantity && $branch) {
            $request->session()->put('preferred_branch', $branch);
        }
        if ($old) {
            $request->session()->forget('bag.'.$old);
        }

        return back();
    }
}
