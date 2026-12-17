<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Branding;
use App\Shop\OrderFinance;
use App\Shop\Region;
use App\Shop\Reports;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class AdminController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $scope = new Reports($user);
        $branch = Access::active($user);
        $permissions = $scope->permissions[$branch] ?? [];
        $can = fn ($key) => in_array($key, $permissions, true);
        $cards = [];
        $board = [];
        $add = function (string $label, int|string $value, string $url, bool $money = false, ?string $currency = null, ?int $precision = null) use (&$cards) {
            $cards[] = compact('label', 'value', 'url', 'money', 'currency', 'precision');
        };
        if ($can('orders.view')) {
            $orders = DB::table('orders')->where('branch_id', $branch);
            $counts = (clone $orders)->groupBy('status')->selectRaw('status,count(*) as total')->pluck('total', 'status');
            foreach (['requested' => 'New requests', 'accepted' => 'Awaiting payment', 'confirmed' => 'Confirmed', 'preparing' => 'Preparing', 'ready' => 'Ready for pickup', 'completed' => 'Completed'] as $status => $label) {
                $board[] = ['label' => $label, 'count' => $counts[$status] ?? 0, 'status' => $status,
                    'orders' => (clone $orders)->where('status', $status)->orderByDesc('updated_at')->limit(4)->select('number', 'total', 'fulfillment')->selectRaw(Reports::CURRENCY)->get()];
            }
            if ($can('payments.view')) {
                $add('Payments to review', (clone $orders)->where(fn ($q) => OrderFinance::reviewQueue($q))->count(), '/admin/orders?status=payments');
            }
            if ($can('refunds.view')) {
                $add('Open refunds', (clone $orders)->whereIn('id', DB::table('refunds')->whereIn('status', ['requested', 'approved', 'submitted'])->select('order_id'))->count(), '/admin/orders?status=refunds');
            }
            if ($can('prescriptions.view')) {
                $add('Optical review', (clone $orders)->whereIn('status', Order::OPEN)->whereIn('rx_status', ['submitted', 'correction', 'fitting'])->count(), '/admin/orders?status=optical');
            }
            $add('Cancellation requests', (clone $orders)->where('cancel_pending', true)->count(), '/admin/orders?status=cancellations');
        }
        if ($can('inventory.view')) {
            $stock = DB::table('stock_levels')->where('branch_id', $branch);
            foreach (['available', 'reserved'] as $field) {
                $add(ucfirst($field).' units', (clone $stock)->sum($field), "/admin/inventory?filter=$field");
            }
            $low = DB::table('frames as f')->leftJoin('stock_levels as s', fn ($q) => $q->on('s.frame_id', 'f.id')->where('s.branch_id', $branch))
                ->where('f.active', true)->whereRaw('coalesce(s.available,0)<=coalesce(s.threshold,3)')->count();
            $add('Low stock', $low, '/admin/inventory?filter=low');
            if ($can('transfers.view')) {
                $add('Transfers', DB::table('transfers')->where('source_id', $branch)->orWhere('destination_id', $branch)->count(), '/admin/inventory#transfers');
            }
        }
        $shop = Branding::details($branch);
        $today = now($shop['time_zone'])->format($shop['date_format']).' · '.$shop['time_zone'];
        $summary = [];
        foreach (['sales' => ['Sales today', 'total'], 'refunds' => ['Refunds today', 'amount'], 'activity' => ['Activity today', null],
            'branches' => ['Branch performance', 'gross'], 'outstanding' => ['Outstanding', 'outstanding']] as $type => [$label,$value]) {
            if (! isset($scope->types[$type])) {
                continue;
            }
            $filters = ['type' => $type];
            if (! in_array($type, ['branches', 'outstanding'])) {
                $filters += ['today' => 1];
            }
            $report = $scope->report(Request::create('/', 'GET', $filters));
            $query = $report['query'];
            $url = '/admin/reports?'.http_build_query($filters);
            if ($type === 'branches') {
                $summary = (clone $query)->limit(10)->get();
            }
            if (! $value) {
                $add($label, $query->count(), $url);

                continue;
            }
            $totals = Reports::summaries($report);
            if (! $totals) {
                $add($label, 0, $url, true, $shop['currency'], $shop['precision']);
            }
            foreach ($totals as $row) {
                $add($label, $row[$value], $url.'&currency='.$row['currency'], true, $row['currency'], $row['precision']);
            }
        }

        return Inertia::render('Admin', compact('cards', 'today', 'summary', 'board'));
    }

    public function reports(Request $request)
    {
        $scope = new Reports($request->user());
        $report = $scope->report($request);
        $query = $report['query'];

        $summaries = Reports::summaries($report);
        $totals = $report['amounts'] ? (count($summaries) === 1 ? array_intersect_key($summaries[0], array_flip($report['totals'])) : [])
            : Reports::totals($query, $report['totals']);

        return Inertia::render('Reports', [
            'types' => $scope->types, 'type' => $report['type'], 'filters' => $report['filters'],
            'branches' => DB::table('branches')->whereIn('id', $scope->scopes[$report['type']])->get(['id', 'name']),
            'dated' => (bool) $report['date'], 'canExport' => $report['canExport'], 'amounts' => $report['amounts'],
            'totals' => $totals, 'summaries' => $summaries,
            'records' => $query->paginate(25)->withQueryString(),
        ]);
    }

    public function export(Request $request)
    {
        $scope = new Reports($request->user());
        $r = $scope->report($request);
        abort_unless($r['canExport'], 403);
        foreach ($scope->scopes[$r['type']] as $id) {
            if (! $request->filled('branch') || $request->integer('branch') === $id) {
                Activity::record('reports.export', $id, $r['type']);
            }
        }

        return response()->streamDownload(function () use ($r) {
            $shop = Branding::details();
            $out = fopen('php://output', 'w');
            $header = true;
            foreach ($r['query']->cursor() as $row) {
                if ($header) {
                    fputcsv($out, array_keys((array) $row), ',', '"', '');
                    $header = false;
                }
                $values = [];
                foreach ($row as $key => $value) {
                    if (in_array($key, $r['amounts']) && $value !== null) {
                        $value = Region::decimal($value, (array) $row);
                    } elseif (in_array($key, ['time', 'verified_at']) && $value) {
                        $value = Region::stamp($value, (array) $row + $shop);
                    } elseif (is_string($value) && preg_match('/^\s*[=+@\-\t\r\n]/u', $value)) {
                        $value = "'".$value;
                    }
                    $values[] = $value;
                }
                fputcsv($out, $values, ',', '"', '');
            }
            fclose($out);
        }, $r['type'].'-'.Region::today(Access::active($request->user())).'.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private,no-store']);
    }

    public function notifications(Request $request)
    {
        return Inertia::render('Notifications', ['records' => Activity::inbox($request->user())->orderByDesc('created_at')->orderBy('id')
            ->paginate(20, ['id', 'message', 'url', 'read_at', 'created_at'])]);
    }

    public function read(Request $request)
    {
        $data = $request->validate(['id' => 'sometimes|required|uuid']);
        if ($request->user()->role !== 'customer' && (! isset($data['id']) || $request->has('branch_id'))) {
            Access::requireBranch($request, 'notifications.view');
        }
        $query = Activity::inbox($request->user());
        if (isset($data['id'])) {
            $query->where('id', $data['id'])->firstOrFail();
        }
        $query->whereNull('read_at')->update(['read_at' => now()]);

        return back();
    }
}
