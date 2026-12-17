<?php

namespace App\Shop;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class Access
{
    public const MODULES = [
        'branches' => 'view create update switch deactivate',
        'staff' => 'view invite resend cancel update suspend reactivate revoke_sessions',
        'roles' => 'view create update archive assign revoke',
        'customers' => 'view',
        'products' => 'view create update publish archive view_cost',
        'categories' => 'manage',
        'attributes' => 'manage',
        'media' => 'manage',
        'settings' => 'view update branch publish finance restore',
        'seo' => 'view manage publish',
        'analytics' => 'manage',
        'content' => 'manage',
        'inventory' => 'view adjust transfer',
        'transfers' => 'view request authorize dispatch receive reject cancel reconcile',
        'orders' => 'view accept reject quote prepare mark_ready complete cancel return',
        'payments' => 'view verify reject download manage',
        'prescriptions' => 'view review download',
        'refunds' => 'view review verify download',
        'notifications' => 'view',
        'reports' => 'view export consolidate',
        'audit' => 'view',
    ];

    public static function catalogue(): array
    {
        $keys = [];
        foreach (self::MODULES as $module => $actions) {
            foreach (explode(' ', $actions) as $action) {
                $keys[] = "$module.$action";
            }
        }

        return $keys;
    }

    public static function branches(User $u): array
    {
        if ($u->suspended_at || ! in_array($u->role, ['owner', 'staff'], true)) {
            return [];
        }

        return DB::table('branches')->where('active', true)
            ->when($u->role !== 'owner', fn ($q) => $q->whereIn('id',
                DB::table('branch_roles as br')->join('roles as r', 'r.id', '=', 'br.role_id')
                    ->where('user_id', $u->id)->where('r.archived', false)->where('r.protected', false)->select('branch_id')))
            ->orderBy('id')->pluck('id')->all();
    }

    public static function permissions(User $u, int $branch): array
    {
        if ($u->suspended_at || ! in_array($u->role, ['owner', 'staff'], true)) {
            return [];
        }
        if ($u->role === 'owner') {
            return DB::table('branches')->where('id', $branch)->where('active', true)->exists() ? self::catalogue() : [];
        }

        return DB::table('branch_roles as br')
            ->join('branches as b', 'b.id', '=', 'br.branch_id')
            ->join('roles as r', 'r.id', '=', 'br.role_id')
            ->join('role_permissions as p', 'p.role_id', '=', 'r.id')
            ->where('br.user_id', $u->id)->where('b.id', $branch)->where('b.active', true)
            ->where('r.archived', false)->where('r.protected', false)
            ->whereIn('p.permission', self::catalogue())->distinct()->orderBy('p.permission')->pluck('p.permission')->all();
    }

    public static function allows(User $u, string $permission, int $branch): bool
    {
        return in_array($permission, self::permissions($u, $branch), true);
    }

    public static function canSwitch(User $u): bool
    {
        $ids = self::branches($u);
        if (count($ids) < 2) {
            return $u->role === 'owner' && count($ids) === 1 && DB::table('branches')->count() > 1;
        }
        foreach ($ids as $id) {
            if (self::allows($u, 'branches.switch', $id)) {
                return true;
            }
        }

        return false;
    }

    public static function combined(User $u): array
    {
        if (! self::canSwitch($u)) {
            return [];
        }

        if ($u->role === 'owner') {
            // Historical reports retain closed locations. They are never active write targets.
            return DB::table('branches')->orderBy('id')->pluck('id')->all();
        }

        return array_values(array_filter(self::branches($u), function ($id) use ($u) {
            return ! array_diff(['reports.consolidate', 'reports.view'], self::permissions($u, $id));
        }));
    }

    public static function active(User $u): ?int
    {
        $ids = self::branches($u);
        $current = session('active_branch');
        if ($current === 'all' && self::combined($u)) {
            return null;
        }
        if (in_array($current, $ids, true) && self::canSwitch($u)) {
            return $current;
        }

        return $ids[0] ?? null;
    }

    public static function requireBranch(Request $r, string $permission): int
    {
        $id = (int) $r->validate(['branch_id' => ['required', 'integer', 'min:1']])['branch_id'];
        abort_unless($r->user() && self::active($r->user()) === $id && self::allows($r->user(), $permission, $id), 403);

        return $id;
    }
}
