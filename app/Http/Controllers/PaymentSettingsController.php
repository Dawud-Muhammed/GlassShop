<?php

namespace App\Http\Controllers;

use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\OrderFiles;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class PaymentSettingsController extends Controller
{
    public function index(Request $request): Response
    {
        $branch = Access::active($request->user());
        abort_unless($request->user()->role === 'owner' && $branch, 403);

        return Inertia::render('PaymentSettings', [
            'methods' => DB::table('payment_methods')->where('branch_id', $branch)->latest('id')
                ->get(['id', 'provider', 'account', 'holder', 'instructions', 'active', DB::raw('qr_path IS NOT NULL as qr')]),
            'paymentHours' => DB::table('branches')->where('id', $branch)->value('payment_hours'),
        ]);
    }

    public function save(Request $r, OrderFiles $files): RedirectResponse
    {
        abort_unless($r->user()->role === 'owner', 403);
        $branch = Access::requireBranch($r, 'payments.manage');
        DB::transaction(function () use ($r, $branch, $files) {
            $row = DB::table('branches')->where('id', $branch)->lockForUpdate()->firstOrFail();
            if ($r->has('payment_hours')) {
                $r->validate(['payment_hours' => 'required|integer|between:1,720']);
                $hours = $r->integer('payment_hours');
                DB::table('branches')->where('id', $branch)->update(['payment_hours' => $hours]);
                Activity::record('payments.manage', $branch, 'Payment window', ['hours' => $row->payment_hours], ['hours' => $hours]);

                return;
            }
            $methods = DB::table('payment_methods')->where('branch_id', $branch);
            $wasActive = (clone $methods)->where('active', true)->exists();
            if ($r->has('id')) {
                $r->validate(['id' => 'required|integer', 'active' => 'required|boolean']);
                $query = (clone $methods)->where('id', $r->integer('id'));
                $method = $query->firstOrFail();
                $state = ['active' => $r->boolean('active')];
                $query->update($state);
                Activity::record('payments.manage', $branch, 'Destination #'.$method->id, ['active' => $method->active], $state);
            } else {
                $data = $r->validate([
                    'provider' => 'required|in:Bank transfer,Telebirr,M-PESA',
                    'holder' => 'required|string|max:100',
                    'account' => ['required', 'string', 'max:80', 'regex:/^\+?[a-zA-Z0-9][a-zA-Z0-9 -]*$/'],
                    'instructions' => 'required|string|max:800',
                    'qr' => ['nullable', 'image', 'mimes:png,jpg,jpeg', 'max:2048', 'dimensions:max_width=2048,max_height=2048'],
                ]);
                unset($data['qr']);
                $id = $methods->insertGetId($data + [
                    'branch_id' => $branch, 'created_at' => now(),
                    'qr_path' => $r->hasFile('qr') ? $files->put('payment-qr', $r->file('qr')) : null,
                ]);
                Activity::record('payments.manage', $branch, 'Destination #'.$id, [], ['provider' => $data['provider']]);
            }
            $active = $methods->where('active', true)->exists();
            if ($active !== $wasActive) {
                DB::table('orders')->where(['branch_id' => $branch, 'status' => 'accepted', 'paid' => 0, 'cancel_pending' => false])
                    ->whereNotIn('id', DB::table('payments')->whereIn('status', ['submitted', 'review'])->select('order_id'))
                    ->where(fn ($q) => $q->whereNull('rx_status')->orWhere('rx_status', 'approved'))
                    ->update(['expires_at' => $active ? now()->addHours($row->payment_hours) : null]);
            }
        });

        return back()->with('success','Payment settings saved.');
    }
}
