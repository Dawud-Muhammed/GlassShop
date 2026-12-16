<?php

namespace App\Shop;

use App\Jobs\SendUpdate;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Activity
{
    // Each branch alert needs both the event permission and access to its linked page.
    private const PAGES = [
        '/admin/orders' => 'orders.view',
        '/admin/inventory' => 'inventory.view',
        '/admin/access' => 'staff.view',
    ];

    private static function safe(array $values): array
    {
        $result = [];
        foreach ($values as $key => $value) {
            if (preg_match('/password|secret|token|digest|document|prescription|proof|evidence|attachment|path|base64|pickup_code|email|phone|address|account|notes|reference/i', (string) $key)) {
                continue;
            }
            if (is_array($value)) {
                $result[$key] = self::safe($value);
            } elseif (is_scalar($value) || $value === null) {
                $result[$key] = is_string($value) ? Str::limit($value, 300) : $value;
            }
        }

        return $result;
    }

    public static function record(string $action, int $branch, string $subject, array $before = [], array $after = []): void
    {
        DB::table('audits')->insert([
            'actor_id' => auth()->id(), 'branch_id' => $branch, 'action' => $action, 'subject' => $subject,
            'prior' => json_encode(self::safe($before), JSON_THROW_ON_ERROR),
            'changes' => json_encode(self::safe($after), JSON_THROW_ON_ERROR),
            'context' => json_encode(['method' => request()->method(), 'route' => request()->route()?->uri(),
                'ip' => request()->ip()], JSON_THROW_ON_ERROR), 'created_at' => now(),
        ]);
    }

    public static function inbox(User $user, bool $current = true): Builder
    {
        $query = DB::table('notifications')->where('user_id', $user->id);
        if ($user->suspended_at) {
            return $query->whereRaw('false');
        }
        $ids = [];
        if ($user->role !== 'customer') {
            $ids = $current ? [Access::active($user)] : Access::branches($user);
        }

        return $query->where(function ($scope) use ($user, $ids) {
            $scope->whereNull('branch_id');
            foreach (array_filter($ids) as $id) {
                $permissions = Access::permissions($user, $id);
                if (in_array('notifications.view', $permissions, true)) {
                    $scope->orWhere(function ($q) use ($id, $permissions) {
                        $q->where('branch_id', $id)
                            ->where(fn ($p) => $p->whereNull('permission')->orWhereIn('permission', $permissions));
                        foreach (self::PAGES as $prefix => $key) {
                            if (! in_array($key, $permissions, true)) {
                                $q->where('url', 'not like', $prefix.'%');
                            }
                        }
                    });
                }
            }
        });
    }

    public static function notify(int $userId, string $message, string $url, ?int $branch = null, ?string $permission = null): void
    {
        $user = User::find($userId);
        if (! $user || $user->suspended_at) {
            return;
        }
        if ($branch) {
            $required = array_filter(['notifications.view', $permission, self::PAGES[parse_url($url, PHP_URL_PATH)] ?? null]);
            if (array_diff($required, Access::permissions($user, $branch))) {
                return;
            }
        }
        $id = (string) Str::uuid();
        DB::table('notifications')->insert([
            'id' => $id, 'user_id' => $userId, 'message' => $message, 'url' => $url, 'branch_id' => $branch,
            'permission' => $permission, 'created_at' => now(),
        ]);
        SendUpdate::dispatch($id)->afterCommit();
    }

    public static function staff(int $branch, string $permission, string $message, string $url): void
    {
        $members = DB::table('branch_roles')->where('branch_id', $branch)->select('user_id');
        User::whereNull('suspended_at')->where(fn ($q) => $q->where('role', 'owner')->orWhereIn('id', $members))
            ->eachById(fn ($user) => self::notify($user->id,$message,$url,$branch,$permission));
    }
}
