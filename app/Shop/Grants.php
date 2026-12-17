<?php

namespace App\Shop;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class Grants
{
    // Serialize changes to the grant graph so concurrent edits cannot pass stale delegation checks.
    public static function lock(): void
    {
        DB::select('SELECT pg_advisory_xact_lock(97246137)');
    }

    // Acquire before branch or order locks. Concurrent readers may proceed but
    // role edits and account suspension must serialize with the entire write.
    public static function lockActor(Request $request, bool $exclusive = false): User
    {
        DB::select('SELECT pg_advisory_xact_lock_shared(97246137)');
        $actor = $request->user();
        $user = User::whereKey($actor->id)->lock($exclusive)->firstOrFail();
        abort_if($user->suspended_at || $user->role !== $actor->role ||
            (int) $user->session_version !== $request->session()->get('session_version', 0), 403);

        return $user;
    }

    public static function roleKeys(int $id): array
    {
        return DB::table('role_permissions')->where('role_id', $id)->orderBy('permission')->pluck('permission')->all();
    }

    public static function assignable(User $actor, int $branch, int $role): bool
    {
        $authority = Access::permissions($actor, $branch);

        return in_array('roles.assign', $authority, true)
            && DB::table('roles')->where('id', $role)->where('archived', false)->where('protected', false)->exists()
            && ! array_diff(self::roleKeys($role), $authority);
    }

    public static function editable(User $actor, int $branch, int $role, string $action, array $keys = []): bool
    {
        if (! DB::table('roles')->where('id', $role)->where('archived', false)->where('protected', false)->exists()) {
            return false;
        }
        $members = DB::table('branch_roles')->where('role_id', $role)->get();
        if ($members->contains('user_id', $actor->id) || ($action === 'roles.archive' && $members->isNotEmpty())) {
            return false;
        }
        $needed = [$action, ...self::roleKeys($role), ...$keys];
        if ($members->isNotEmpty()) {
            // Editing an assigned role changes privileges without touching its membership rows.
            $needed[] = 'roles.assign';
            $needed[] = 'roles.revoke';
        }
        foreach ($members->pluck('branch_id')->push($branch)->unique() as $id) {
            if ($actor->role !== 'owner' && array_diff($needed, Access::permissions($actor, $id))) {
                return false;
            }
        }

        return true;
    }

    /** The signed-up user gets precisely what was offered, even if a role later changes. */
    public static function snapshot(User $actor, array $grants): ?array
    {
        $rows = [];
        foreach ($grants as $grant) {
            $branch = (int) $grant['branch_id'];
            $role = (int) $grant['role_id'];
            if (! Access::allows($actor, 'staff.invite', $branch) || ! self::assignable($actor, $branch, $role)) {
                return null;
            }
            $rows["$branch.$role"] = ['branch_id' => $branch, 'role_id' => $role, 'permissions' => self::roleKeys($role)];
        }

        return array_values($rows);
    }

    public static function stillValid(object $invite): bool
    {
        $actor = User::find($invite->inviter_id);
        $expected = json_decode($invite->grants, true);

        return $actor && $expected && self::snapshot($actor, $expected) == $expected;
    }
}
