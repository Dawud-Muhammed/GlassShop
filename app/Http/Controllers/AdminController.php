<?php

namespace App\Http\Controllers;

use App\Shop\Access;
use App\Shop\Activity;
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
        $add = function (string $label, int $value, string $url, bool $money = false) use (&$cards) {
            $cards[] = compact('label', 'value', 'url', 'money');
        };
        if ($can('orders.view')) {
            $orders = DB::table('orders')->where('branch_id', $branch);
            $counts = (clone $orders)->groupBy('status')->selectRaw('status,count(*) as total')->pluck('total', 'status');
            foreach (['requested' => 'New requests', 'accepted' => 'Awaiting payment', 'confirmed' => 'Confirmed', 'preparing' => 'Preparing', 'ready' => 'Ready for pickup', 'completed' => 'Completed'] as $status => $label) {
                $board[] = ['label' => $label, 'count' => $counts[$status] ?? 0, 'status' => $status,
                    'orders' => (clone $orders)->where('status', $status)->orderByDesc('updated_at')->limit(4)->get(['number', 'total', 'fulfillment'])];
            }
            foreach (['payments' => ['submitted', 'review'], 'refunds' => ['requested', 'approved', 'submitted']] as $name => $states) {
                if ($can($name.'.view')) {
                    $add($name === 'payments' ? 'Payments to review' : 'Open refunds', (clone $orders)->whereIn('id',
                        DB::table($name)->whereIn('status', $states)->select('order_id'))->count(), "/admin/orders?status=$name");
                }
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
        $today = today()->toDateString();
        $summary = [];
        foreach (['sales' => ['Sales today', 'total'], 'refunds' => ['Refunds today', 'amount'], 'activity' => ['Activity today', null],
            'branches' => ['Branch performance', 'gross'], 'outstanding' => ['Outstanding', 'outstanding']] as $type => [$label,$value]) {
            if (! isset($scope->types[$type])) {
                continue;
            }
            $filters = ['type' => $type];
            if (! in_array($type, ['branches', 'outstanding'])) {
                $filters += ['from' => $today, 'to' => $today];
            }
            $report = $scope->report(Request::create('/', 'GET', $filters));
            $query = $report['query'];
            $url = '/admin/reports?'.http_build_query($filters);
            if ($type === 'branches') {
                $summary = (clone $query)->limit(10)->get();
            }
            $add($label, $value ? Reports::totals($query, [$value])[$value] : $query->count(), $url, (bool) $value);
        }

        return Inertia::render('Admin', compact('cards', 'today', 'summary', 'board'));
    }

    public function reports(Request $request)
    {
        $scope = new Reports($request->user());
        $report = $scope->report($request);
        $query = $report['query'];

        return Inertia::render('Reports', [
            'types' => $scope->types, 'type' => $report['type'], 'filters' => $report['filters'],
            'branches' => DB::table('branches')->whereIn('id', $scope->scopes[$report['type']])->get(['id', 'name']),
            'dated' => (bool) $report['date'], 'canExport' => $report['canExport'], 'amounts' => $report['amounts'],
            'totals' => Reports::totals($query, $report['totals']),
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
            $out = fopen('php://output', 'w');
            $header = true;
            foreach ($r['query']->cursor() as $row) {
                if ($header) {
                    fputcsv($out, array_map(fn ($key) => in_array($key, $r['amounts']) ? $key.'_ETB' : $key, array_keys((array) $row)), ',', '"', '');
                    $header = false;
                }
                $values = [];
                foreach ($row as $key => $value) {
                    if (in_array($key, $r['amounts']) && $value !== null) {
                        $value = number_format($value / 100, 2, '.', '');
                    } elseif (is_string($value) && preg_match('/^\s*[=+@\-\t\r\n]/u', $value)) {
                        $value = "'".$value;
                    }
                    $values[] = $value;
                }
                fputcsv($out, $values, ',', '"', '');
            }
            fclose($out);
        }, $r['type'].'-'.today()->toDateString().'.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private,no-store']);
    }

    public function notifications(Request $request)
    {
        return Inertia::render('Notifications', ['records' => Activity::inbox($request->user())->orderByDesc('created_at')->orderBy('id')
            ->paginate(20, ['id', 'message', 'url', 'read_at', 'created_at'])]);
    }

    public function read(Request $request)
    {
        $data = $request->validate(['id' => 'sometimes|required|uuid']);
        $query = Activity::inbox($request->user());
        if (isset($data['id'])) {
            $query->where('id',$data['id'])->firstOrFail();
        }
        $query->whereNull('read_at')->update(['read_at' => now()]);

        return back();
    }
}
