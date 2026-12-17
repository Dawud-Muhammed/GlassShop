<?php

namespace App\Http\Controllers;

use App\Shop\Access;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

final class DirectoryController extends Controller
{
    public function customers(Request $request): Response
    {
        $branch = Access::active($request->user());
        abort_unless($branch && Access::allows($request->user(), 'customers.view', $branch), 403);
        $q = $request->validate(['q' => 'nullable|string|max:100'])['q'] ?? '';
        // Membership comes from account IDs on this branch's orders. Contact details are not credentials.
        $records = DB::table('orders as o')->join('users as u', 'o.user_id', 'u.id')
            ->where('o.branch_id', $branch)->where('u.role', 'customer')
            ->selectRaw('u.id,u.name,u.email,count(*) as purchases,max(o.created_at) as latest')
            ->when($q !== '', function ($query) use ($q, $branch) {
                $term = '%'.addcslashes($q, '%_\\').'%';
                $query->where(fn ($filter) => $filter->whereAny(['u.name', 'u.email'], 'ilike', $term)
                    ->orWhereIn('o.user_id', DB::table('orders')->where('branch_id', $branch)
                        ->where(fn ($orders) => $orders->whereAny(['number', 'name', 'phone'], 'ilike', $term)
                            ->when(preg_match('/^\+?[0-9 ()-]{7,30}$/', $q), fn ($orders) => $orders
                                ->orWhereRaw("regexp_replace(phone,'[^0-9]','','g') like ?", ['%'.ltrim(preg_replace('/\D/', '', $q), '0')])))->select('user_id')));
            })
            ->groupBy('u.id')->orderByDesc('latest')->orderBy('u.id')->paginate(20)->withQueryString();

        return Inertia::render('Directory', compact('records', 'q') + ['audit' => false]);
    }

    public function audit(Request $request): Response
    {
        $branch = Access::active($request->user());
        abort_unless($branch && Access::allows($request->user(), 'audit.view', $branch), 403);
        $q = $request->validate(['q' => 'nullable|string|max:100'])['q'] ?? '';
        // No private payloads, file references, IP addresses or historical free-text values in this feed.
        $records = DB::table('audits as a')->leftJoin('users as u', 'a.actor_id', 'u.id')
            ->where('a.branch_id', $branch)->select(['a.id', 'a.created_at', 'a.action', 'a.subject', 'a.actor_id'])
            ->selectRaw("CASE WHEN u.role='customer' THEN 'Customer' ELSE u.name END AS actor")
            ->when($q !== '', fn ($filter) => $filter->whereAny(['a.action', 'a.subject'], 'ilike', '%'.addcslashes($q, '%_\\').'%'))
            ->orderByDesc('a.id')->paginate(25)->withQueryString();

        return Inertia::render('Directory', compact('records', 'q') + ['audit' => true]);
    }
}
