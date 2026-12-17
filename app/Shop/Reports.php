<?php

namespace App\Shop;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class Reports
{
    // Imported and pre-regional orders were all issued in ETB with two minor digits.
    public const CURRENCY = "coalesce(terms->>'currency', 'ETB') as currency, coalesce((terms->>'precision')::int, 2) as precision";

    private const TYPES = [
        'sales' => ['Sales', 'reports.view', 'orders.view'],
        'orders' => ['Orders', 'reports.view', 'orders.view'],
        'products' => ['Product performance', 'reports.view', 'orders.view'],
        'branches' => ['Branch performance', 'reports.view', 'orders.view', 'refunds.view'],
        'payments' => ['Verified payments', 'reports.view', 'payments.view'],
        'outstanding' => ['Outstanding balances', 'reports.view', 'payments.view'],
        'refunds' => ['Verified refunds', 'reports.view', 'refunds.view'],
        'stock' => ['Stock on hand', 'reports.view', 'inventory.view'],
        'valuation' => ['Inventory valuation', 'reports.view', 'inventory.view', 'products.view_cost'],
        'low' => ['Low stock', 'reports.view', 'inventory.view'],
        'movements' => ['Stock movements', 'reports.view', 'inventory.view'],
        'activity' => ['Staff activity', 'audit.view'],
    ];

    private array $zones = [];

    public array $types = [];

    public array $scopes = [];

    public array $permissions = [];

    public function __construct(User $user)
    {
        $active = Access::active($user);
        foreach ($active ? [$active] : Access::combined($user) as $id) {
            $this->permissions[$id] = ! $active && $user->role === 'owner' ? Access::catalogue() : Access::permissions($user, $id);
            foreach (self::TYPES as $key => $definition) {
                if (! array_diff(array_slice($definition, 1), $this->permissions[$id])) {
                    $this->types[$key] = $definition[0];
                    $this->scopes[$key][] = $id;
                }
            }
        }
    }

    /** Screen, totals and CSV use the same scoped SQL, including the same business-day boundaries. */
    public function report(Request $request): array
    {
        $filters = $request->validate([
            'type' => 'nullable|string', 'from' => 'nullable|date_format:Y-m-d', 'to' => 'nullable|date_format:Y-m-d',
            'currency' => 'nullable|string|regex:/^[A-Z]{3}$/', 'today' => 'nullable|boolean', 'week' => 'nullable|boolean',
            'q' => 'nullable|string|max:100', 'branch' => 'nullable|integer', 'status' => 'nullable|string|max:40',
        ]);
        $type = $filters['type'] ?? array_key_first($this->types);
        abort_unless(isset($this->types[$type]), 403);
        $ids = $this->scopes[$type];
        $canExport = collect($ids)->every(fn ($id) => in_array('reports.export', $this->permissions[$id], true));
        if ($request->filled('branch')) {
            abort_unless(in_array($request->integer('branch'), $ids, true), 403);
            $ids = [$request->integer('branch')];
        }
        $from = $filters['from'] ?? null;
        $to = $filters['to'] ?? null;
        if ($from && $to && $to < $from) {
            throw ValidationException::withMessages(['to' => 'Use an end date on or after the start date.']);
        }
        $amounts = [];
        $totals = [];
        $date = null;
        $search = [];
        $query = DB::table('branches as b')->whereIn('b.id', $ids)->select('b.name as branch');
        switch ($type) {
            case 'activity':
                $query->join('audits as a', 'a.branch_id', 'b.id')->leftJoin('users as u', 'a.actor_id', 'u.id')
                    ->addSelect('a.created_at as time', DB::raw("CASE WHEN u.role='customer' THEN 'Customer' ELSE u.name END AS actor"), 'a.action', 'a.subject')->orderByDesc('a.id');
                // Export only operational changes, even when older audit records contain private free text.
                foreach (['prior', 'changes'] as $key) {
                    $query->selectRaw("(select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(case when jsonb_typeof(a.$key) = 'object' then a.$key else '{}'::jsonb end) as fields(k, v)
                        where k in ('status','active','version','step','archived','cancel_pending','physical','reserved','unavailable','quantity','hours')
                        and jsonb_typeof(v) in ('string','boolean','number')) as $key");
                }
                $search = ['a.action', 'a.subject'];
                $date = 'a.created_at';
                break;
            case 'movements':
                $query->join('stock_movements as m', 'm.branch_id', 'b.id')->join('frames as f', 'f.id', 'm.frame_id')
                    ->leftJoin('users as u', 'u.id', 'm.actor_id')
                    ->addSelect('m.created_at as time', 'm.frame_id as variant_id', 'f.sku as current_sku', 'm.type', 'm.quantity', 'm.physical', 'm.reserved', 'm.unavailable', 'm.reason', 'm.reference', DB::raw("CASE WHEN u.role='customer' THEN 'Customer' ELSE u.name END AS actor"))
                    ->orderByDesc('m.id');
                $totals = ['physical', 'reserved', 'unavailable'];
                $date = 'm.created_at';
                $search = ['m.type', 'm.reference', 'f.sku'];
                break;
            case 'stock':
            case 'low':
            case 'valuation':
                $query->where('b.active', true)->crossJoin('frames as f')->leftJoin('stock_levels as s', fn ($j) => $j->on('s.frame_id', 'f.id')->on('s.branch_id', 'b.id'))
                    ->addSelect('f.sku', 'f.name')
                    ->selectRaw('coalesce(s.physical,0) physical, coalesce(s.reserved,0) reserved, coalesce(s.unavailable,0) unavailable, coalesce(s.available,0) available, coalesce(s.threshold,3) threshold')
                    ->orderBy('b.id')->orderBy('f.id');
                $totals = ['physical', 'reserved', 'unavailable', 'available'];
                if ($type === 'valuation') {
                    $query->selectRaw('f.cost, f.cost * coalesce(s.physical,0) as valuation');
                    $amounts = ['cost', 'valuation'];
                    $totals[] = 'valuation';
                }
                if ($type === 'low') {
                    $query->where('f.active', true)->whereRaw('coalesce(s.available,0)<=coalesce(s.threshold,3)');
                }
                $search = ['f.sku', 'f.name'];
                break;
            default:
                $query->join('orders as o', 'o.branch_id', 'b.id');
                if (! in_array($type, ['branches', 'products'])) {
                    $query->select(DB::raw('coalesce(o.branch_name,b.name) as branch'));
                }
                if ($request->filled('currency')) {
                    $query->whereRaw("coalesce(o.terms->>'currency','ETB') = ?", [$filters['currency']]);
                }
                $date = 'o.completed_at';
                $search = ['o.number', 'o.branch_name'];
                if (in_array($type, ['sales', 'branches', 'products'])) {
                    $query->where('o.status', 'completed');
                }
                if ($type === 'products') {
                    $query->join('order_items as i', 'i.order_id', 'o.id')->addSelect('i.sku', 'i.name')
                        ->selectRaw('sum(i.quantity) units,sum(i.quantity*i.price) gross')->groupBy('b.id', 'i.sku', 'i.name')
                        ->orderByDesc('gross')->orderBy('b.id')->orderBy('i.sku')->orderBy('i.name');
                    $amounts = ['gross'];
                    $totals = ['units', 'gross'];
                    $search = ['i.sku', 'i.name'];
                } elseif ($type === 'branches') {
                    $query->selectRaw('count(*) handovers,sum(o.total) gross,sum(o.refunded) refunded,sum(o.total-o.refunded) net')
                        ->groupBy('b.id')->orderByDesc('gross')->orderBy('b.id');
                    $amounts = ['gross', 'refunded', 'net'];
                    $totals = ['handovers', ...$amounts];
                } elseif (in_array($type, ['payments', 'refunds'])) {
                    $date = 'p.verified_at';
                    $query->join("$type as p", 'p.order_id', 'o.id')->where('p.status', 'verified')
                        ->addSelect('o.number', 'p.verified_at', 'p.amount')->orderByDesc('p.id');
                    if ($type === 'payments') {
                        $query->addSelect('p.provider');
                        $search[] = 'p.provider';
                    }
                    $amounts = $totals = ['amount'];
                } else {
                    if ($type !== 'sales') {
                        $date = 'o.created_at';
                    }
                    $query->addSelect('o.number', 'o.status', "$date as time", 'o.total')->orderByDesc('o.id');
                    $amounts = $totals = ['total'];
                    if ($type === 'outstanding') {
                        $query->where('o.status', 'accepted')->whereColumn('o.total', '>', 'o.paid')
                            ->selectRaw('o.paid, o.total-o.paid as outstanding');
                        $amounts = $totals = ['total', 'paid', 'outstanding'];
                    }
                    if ($type === 'orders' && $request->filled('status')) {
                        $query->where('o.status', $filters['status']);
                    }
                }
        }
        $shop = Branding::details();
        if ($amounts && $type !== 'valuation') {
            $query->selectRaw(self::CURRENCY);
            if (in_array($type, ['branches', 'products'])) {
                $query->groupBy('currency', 'precision')->orderBy('currency')->orderBy('precision');
            }
        } elseif ($type === 'valuation') {
            $query->selectRaw('?::text as currency, ?::int as precision', [$shop['currency'], $shop['precision']]);
        }
        if ($date) {
            // Filter each branch at its local midnight while retaining indexed comparisons in storage time.
            $zones = [];
            foreach ($ids as $id) {
                $zone = $this->zones[$id] ??= Branding::details($id)['time_zone'];
                $zones[$zone][] = $id;
            }
            if ($from || $to || $request->boolean('today') || $request->boolean('week')) {
                $query->where(function ($any) use ($zones, $date, $from, $to, $request, $shop) {
                    foreach ($zones as $zone => $branches) {
                        $any->orWhere(function ($q) use ($date, $branches, $zone, $from, $to, $request, $shop) {
                            $q->whereIn('b.id', $branches);
                            if ($request->boolean('today')) {
                                $from = $to = now($zone)->toDateString();
                            } elseif ($request->boolean('week')) {
                                $start = now($zone)->startOfWeek((int) $shop['week_start']);
                                $from = $start->toDateString();
                                $to = $start->addDays(6)->toDateString();
                            }
                            if ($from) {
                                $q->where($date, '>=', Region::boundary($from, $zone));
                            }
                            if ($to) {
                                $q->where($date, '<', Region::boundary($to, $zone, true));
                            }
                        });
                    }
                });
            }
            if (! in_array($type, ['products', 'branches'])) {
                $cases = [];
                foreach ($zones as $branches) {
                    $cases[] = 'when b.id in ('.implode(',', array_map('intval', $branches)).') then ?';
                }
                $query->selectRaw('case '.implode(' ', $cases).' end as time_zone', array_keys($zones));
            }
        }
        if ($request->filled('q')) {
            $query->whereAny($search, 'ilike', '%'.addcslashes($filters['q'], '%_\\').'%');
        }

        return compact('type', 'query', 'date', 'filters', 'canExport', 'totals', 'amounts');
    }

    /** Return independent totals for each currency. Values from different markets are never added. */
    public static function summaries(array $report): array
    {
        if (! $report['amounts']) {
            return [];
        }
        $totals = DB::query()->fromSub((clone $report['query'])->reorder(), 'results')
            ->select('currency', 'precision')->groupBy('currency', 'precision')->orderBy('currency');
        foreach ($report['totals'] as $column) {
            $totals->selectRaw("coalesce(sum($column),0) as $column");
        }

        return $totals->get()->map(fn ($row) => (array) $row)->all();
    }

    public static function totals(Builder $query, array $fields): array
    {
        if (! $fields) {
            return [];
        }
        $totals = DB::query()->fromSub((clone $query)->reorder(), 'results');
        foreach ($fields as $column) {
            $totals->selectRaw("coalesce(sum($column),0) as $column");
        }

        return (array) $totals->first();
    }
}
