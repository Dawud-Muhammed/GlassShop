<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Branding;
use App\Shop\Discovery;
use App\Shop\Favorites;
use App\Shop\Reports;
use App\Shop\ShoppingBag;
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
            'canTestMail' => $request->user()?->role === 'owner' && config('mail.default') === 'gmail',
            'hostedDemo' => app()->environment('demo'),
            'shop' => function () use ($request) {
                $shop = Branding::forVisitor();
                $actor = $request->user();
                if ($actor && $actor->role !== 'customer' && $request->is('admin', 'admin/*', 'notifications') && ($id = Access::active($actor))) {
                    $shop['time_zone'] = Branding::details($id)['time_zone'];
                }

                return $shop;
            },
            'discovery' => fn () => app(Discovery::class)->current($request),
            'auth' => fn () => ['user' => $request->user()?->only('id', 'name', 'email', 'role')],
            'workspace' => fn () => $this->workspace($request->user()),
            'unread' => fn () => $request->user() ? Activity::inbox($request->user())->whereNull('read_at')->count() : 0,
            'saved' => fn () => app(Favorites::class)->ids(),
            'preferredBranch' => $request->session()->get('preferred_branch'),
            'bagItems' => fn () => $request->session()->get('bag') ? app(ShoppingBag::class)->summary() : [],
            'bagCount' => array_sum($request->session()->get('bag', [])),
            'bag' => (object) $request->session()->get('bag', []),
            'success' => fn () => $request->session()->get('success'),
        ];
    }
}
