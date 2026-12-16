<?php

namespace App\Policies;

use App\Models\User;
use App\Shop\Access;
use Illuminate\Support\Facades\DB;

class UserPolicy
{
    public function manage(User $actor, User $target, int $branch, string $permission): bool
    {
        if ($actor->is($target) || $target->role !== 'staff' || ! Access::allows($actor, $permission, $branch)) {
            return false;
        }
        if (($permission === 'staff.reactivate' && ! $target->suspended_at)
            || ($permission === 'staff.suspend' && $target->suspended_at)) {
            return false;
        }
        if ($actor->role === 'owner') {
            return true;
        }
        $memberships = DB::table('branch_roles')->where('user_id', $target->id)->get();
        if (! $memberships->contains('branch_id', $branch)) {
            return false;
        }
        // Account-wide changes affect every branch, including during reactivation.
        $branches = str_starts_with($permission, 'roles.') ? [$branch] : $memberships->pluck('branch_id')->unique();
        foreach ($branches as $id) {
            $permissions = DB::table('role_permissions')->whereIn('role_id', $memberships->where('branch_id', $id)->pluck('role_id'))->pluck('permission');
            if (array_diff([$permission, ...$permissions], Access::permissions($actor, $id))) {
                return false;
            }
        }

        return true;
    }
}
