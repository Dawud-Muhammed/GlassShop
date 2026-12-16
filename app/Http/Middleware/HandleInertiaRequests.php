<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Branding;
use App\Shop\Reports;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    private function workspace(?User $user): ?array
    {
        if (! $user || $user->role === 'customer') {
            return null;
        }
        $id = Access::active($user);
        $combined = Access::combined($user);
        $switchable = Access::canSwitch($user);
        $permissions = $id ? Access::permissions($user, $id) : ($combined ? ['reports.view'] : []);

        return [
            'branch_id' => $id, 'permissions' => $permissions,
            'branches' => DB::table('branches')->whereIn('id', $switchable ? Access::branches($user) : [$id])->orderBy('name')->get(['id', 'name']),
            'reports' => (bool) (new Reports($user))->types, 'switchable' => $switchable, 'combined' => (bool) $combined,
        ];
    }

    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'shop' => fn () => Branding::details(),
            'auth' => fn () => ['user' => $request->user()?->only('id', 'name', 'email', 'role')],
            'workspace' => fn () => $this->workspace($request->user()),
            'unread' => fn () => $request->user() ? Activity::inbox($request->user())->whereNull('read_at')->count() : 0,
            'bagCount' => array_sum($request->session()->get('bag', [])),
            'bag' => (object) $request->session()->get('bag', []),
            'success' => fn () => $request->session()->get('success'),
        ];
    }
}
