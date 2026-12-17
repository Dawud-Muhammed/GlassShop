<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Grants;
use App\Shop\Inventory;
use App\Shop\Region;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class AccessController extends Controller
{
    public function switch(Request $request): RedirectResponse
    {
        $actor = $request->user();
        abort_unless(Access::canSwitch($actor), 403);
        $value = $request->input('branch_id');
        if ($value === 'all') {
            abort_unless(Access::combined($actor), 403);
        } else {
            $value = filter_var($value, FILTER_VALIDATE_INT);
            abort_unless(in_array($value, Access::branches($actor), true), 403);
        }
        $request->session()->put('active_branch', $value);

        return redirect('/admin');
    }

    public function index(Request $request): Response
    {
        $actor = $request->user();
        $branch = Access::active($actor);
        abort_unless($branch, 403);
        $permissions = Access::permissions($actor, $branch);
        $can = fn ($key) => in_array($key, $permissions, true);
        abort_unless($can('staff.view') || $can('branches.view') || $can('roles.view'), 403);
        $owner = $actor->role === 'owner';
        $team = [];
        $roles = [];
        $offers = [];
        $invites = [];
        $branches = [];
        if ($can('staff.view')) {
            $members = User::where('role', 'staff')
                ->when(! $owner, fn ($q) => $q->whereIn('id', DB::table('branch_roles')->where('branch_id', $branch)->select('user_id')))
                ->orderBy('name')->get();
            foreach ($members as $member) {
                $assigned = DB::table('branch_roles')->where('user_id', $member->id)->where('branch_id', $branch)->pluck('role_id');
                $team[] = [
                    ...$member->only('id', 'name', 'email', 'phone', 'suspended_at'),
                    'assigned' => $assigned,
                    'actions' => array_values(array_filter(['staff.update', 'staff.suspend', 'staff.reactivate', 'staff.revoke_sessions', 'roles.assign', 'roles.revoke'],
                        fn ($permission) => Gate::allows('manage', [$member, $branch, $permission]))),
                ];
            }
            if ($can('staff.invite') && $can('roles.assign')) {
                foreach (DB::table('branches')->whereIn('id', Access::branches($actor))->orderBy('name')->get(['id', 'name']) as $location) {
                    $authority = Access::permissions($actor, $location->id);
                    if (! array_diff(['roles.assign', 'staff.invite'], $authority)) {
                        $offers[] = ['id' => $location->id, 'name' => $location->name, 'permissions' => $authority];
                    }
                }
            }
            if ($can('staff.invite') || $can('staff.cancel') || $can('staff.resend')) {
                $invites = DB::table('invitations')->where('branch_id', $branch)
                    ->when(! $owner, fn ($q) => $q->where('inviter_id', $actor->id))
                    ->whereNull('accepted_at')->whereNull('cancelled_at')->latest('id')->get()
                    ->map(fn ($invite) => ['id' => $invite->id, 'name' => $invite->name, 'email' => $invite->email,
                        'expires_at' => $invite->expires_at, 'canResend' => $can('staff.resend') && Grants::stillValid($invite)]);
            }
        }
        if ($can('roles.view') || $can('roles.assign') || $can('roles.revoke')) {
            $roles = DB::table('roles')->where('protected', false)->where('archived', false)->orderBy('name')->get()
                ->map(function ($role) use ($actor, $branch, $can) {
                    $keys = Grants::roleKeys($role->id);

                    return ['id' => $role->id, 'name' => $role->name, 'description' => $role->description, 'permissions' => $keys,
                        'editable' => $can('roles.update') && Grants::editable($actor, $branch, $role->id, 'roles.update'),
                        'archivable' => $can('roles.archive') && Grants::editable($actor, $branch, $role->id, 'roles.archive'),
                        'assignable' => Grants::assignable($actor, $branch, $role->id),
                    ];
                });
        }
        if ($can('branches.view')) {
            $branches = DB::table('branches')->where(fn ($q) => $q->where('id', $branch)->when($owner, fn ($q) => $q->orWhere('active', false)))
                ->orderByDesc('active')->get(['id', 'name', 'code', 'address', 'phone', 'hours', 'manager_id', 'pickup', 'active']);
        }
        $history = $can('audit.view') ? DB::table('audits')->where('branch_id', $branch)
            ->where(fn ($q) => $q->where('action', 'like', 'roles.%')->orWhere('action', 'like', 'staff.%')->orWhere('action', 'like', 'branches.%'))
            ->latest('id')->limit(30)->get(['id', 'action', 'subject', 'prior', 'changes', 'actor_id', 'created_at']) : [];

        return Inertia::render('Access', compact('team', 'roles', 'offers', 'invites', 'branches', 'history'));
    }

    public function branch(Request $request, ?int $id = null): RedirectResponse
    {
        DB::transaction(function () use ($request, $id) {
            Grants::lock();
            $actor = $request->user();
            $action = $id ? 'branches.update' : 'branches.create';
            $branch = Access::requireBranch($request, $action);
            $existing = $id ? DB::table('branches')->where('id', $id)->lockForUpdate()->firstOrFail() : null;
            if ($existing && ! $existing->active) {
                abort_unless($actor->role === 'owner' && $request->boolean('reactivate') && ! $request->boolean('deactivate'), 403);
                DB::table('branches')->where('id', $id)->update(['active' => true, 'updated_at' => now()]);
                Activity::record('branches.update', $id, "Branch $id", ['active' => false], ['active' => true]);

                return;
            }
            abort_if($id && $id !== $branch, 403);
            if ($id && $request->boolean('deactivate')) {
                Access::requireBranch($request, 'branches.deactivate');
                $this->checkClosure($id);
                DB::table('branches')->where('id', $id)->update(['active' => false, 'updated_at' => now()]);
                Activity::record('branches.deactivate', $id, "Branch $id", ['active' => true], ['active' => false]);

                return;
            }
            if (is_string($request->input('code'))) {
                $request->merge(['code' => strtoupper($request->input('code'))]);
            }
            $data = $request->validate([
                'name' => 'required|string|max:100', 'code' => ['required', 'regex:/^[A-Z0-9_-]{1,20}$/', Rule::unique('branches', 'code')->ignore($id)],
                'address' => 'nullable|string|max:255', 'phone' => 'nullable|string|max:32', 'hours' => 'nullable|string|max:255', 'pickup' => 'required|boolean',
                'manager_id' => 'nullable|integer',
            ]);
            if (array_key_exists('manager_id', $data) && (int) $data['manager_id'] !== (int) $existing?->manager_id) {
                abort_unless(Access::allows($actor, 'staff.view', $branch) && (int) $data['manager_id'] !== $actor->id, 403);
            }
            if (isset($data['manager_id'])) {
                $manager = User::where('role', 'staff')->whereNull('suspended_at')->find($data['manager_id']);
                if (! $id || ! $manager || ! in_array($id, Access::branches($manager), true)) {
                    throw ValidationException::withMessages(['manager_id' => 'Select an active team member at this branch.']);
                }
            }
            if ($id) {
                DB::table('branches')->where('id', $id)->update($data + ['updated_at' => now()]);
                if ($existing->pickup !== $request->boolean('pickup')) {
                    Inventory::pickupChanged($id);
                }
            } else {
                $id = DB::table('branches')->insertGetId($data + ['created_at' => now(), 'updated_at' => now()]);
            }
            Activity::record($action, $id, "Branch $id", (array) $existing, $data);
        });

        return redirect('/admin/access')->with('success', 'Branch saved.');
    }

    private function checkClosure(int $id): void
    {
        if (DB::table('branches')->where('active', true)->count() <= 1) {
            throw ValidationException::withMessages(['branch' => 'Keep at least one active branch.']);
        }
        if (DB::table('orders')->where('branch_id', $id)->whereIn('status', ['requested', 'accepted', 'confirmed', 'preparing', 'ready'])->exists()
            || DB::table('orders')->where('branch_id', $id)->whereIn('status', ['expired', 'cancelled'])->whereColumn('paid', '>', 'refunded')->exists()
            || DB::table('orders')->join('payments', 'payments.order_id', '=', 'orders.id')->where('branch_id', $id)->whereIn('payments.status', ['submitted', 'review'])->exists()
            || DB::table('orders')->join('refunds', 'refunds.order_id', '=', 'orders.id')->where('branch_id', $id)->whereIn('refunds.status', ['requested', 'approved', 'submitted'])->exists()
            || DB::table('transfers')->where(fn ($q) => $q->where('source_id', $id)->orWhere('destination_id', $id))->whereIn('status', ['requested', 'authorized', 'dispatched', 'short'])->exists()
            || DB::table('stock_levels')->where('branch_id', $id)->where('physical', '>', 0)->exists()) {
            throw ValidationException::withMessages(['branch' => 'Resolve open orders, payments, refunds and transfers and clear stock before closing this branch.']);
        }
    }

    public function role(Request $request, ?int $id = null): RedirectResponse
    {
        DB::transaction(function () use ($request, $id) {
            Grants::lock();
            $action = $id ? ($request->boolean('archive') ? 'roles.archive' : 'roles.update') : 'roles.create';
            $branch = Access::requireBranch($request, $action);
            $actor = $request->user();
            if ($id) {
                abort_unless(Grants::editable($actor, $branch, $id, $action), 403);
            }
            if ($action === 'roles.archive') {
                DB::table('roles')->where('id', $id)->update(['archived' => true, 'updated_at' => now()]);
                Activity::record($action, $branch, "Role $id", ['archived' => false], ['archived' => true]);

                return;
            }
            $data = $request->validate(['name' => ['required', 'string', 'max:80', Rule::unique('roles', 'name')->ignore($id)],
                'description' => 'nullable|string|max:500', 'permissions' => 'required|array|list|min:1', 'permissions.*' => ['string', 'distinct', Rule::in(Access::catalogue())]]);
            $keys = $data['permissions'];
            abort_if(array_diff($keys, Access::permissions($actor, $branch)) || in_array('payments.manage', $keys, true), 403);
            unset($data['permissions']);
            $before = [];
            if ($id) {
                abort_unless(Grants::editable($actor, $branch, $id, $action, $keys), 403);
                $before = (array) DB::table('roles')->where('id', $id)->first(['name', 'description']);
                $before['permissions'] = Grants::roleKeys($id);
                DB::table('roles')->where('id', $id)->update($data + ['updated_at' => now()]);
                DB::table('role_permissions')->where('role_id', $id)->delete();
            } else {
                $id = DB::table('roles')->insertGetId($data + ['created_at' => now(), 'updated_at' => now()]);
            }
            // Existing installations can add a newly introduced permission on the first authorized grant.
            DB::table('permissions')->insertOrIgnore(array_map(fn ($key) => ['key' => $key], $keys));
            DB::table('role_permissions')->insert(array_map(fn ($key) => ['role_id' => $id, 'permission' => $key], $keys));
            $members = DB::table('branch_roles')->where('role_id', $id)->get();
            foreach ($members->pluck('branch_id')->push($branch)->unique() as $affected) {
                Activity::record($action, $affected, "Role $id", $before, $data + ['permissions' => $keys]);
            }
            foreach ($members->pluck('user_id')->unique() as $user) {
                Activity::notify($user, 'Your staff permissions changed. Review your workspace.', '/admin');
            }
        });

        return back()->with('success', 'Role saved.');
    }

    public function team(Request $request, int $user, string $action): RedirectResponse
    {
        DB::transaction(function () use ($request, $user, $action) {
            Grants::lock();
            $member = User::lockForUpdate()->findOrFail($user);
            if ($action === 'roles') {
                $this->assign($request, $member);

                return;
            }
            $key = 'staff.'.$action;
            $branch = Access::requireBranch($request, $key);
            Gate::authorize('manage', [$member, $branch, $key]);
            $fields = ['name', 'phone', 'suspended_at'];
            $before = Arr::only($member->toArray(), $fields);
            if ($action === 'update') {
                $data = $request->validate(['name' => 'required|string|max:100', 'phone' => 'nullable|string|max:32']);
                $member->name = $data['name'];
                $member->phone = isset($data['phone']) ? Region::phone($data['phone']) : null;
                $member->save();
            } else {
                if ($action === 'suspend') {
                    $member->suspended_at = now();
                    DB::table('branches')->where('manager_id', $member->id)->update(['manager_id' => null]);
                } elseif ($action === 'reactivate') {
                    $member->suspended_at = null;
                }
                $member->revokeSessions();
            }
            Activity::record($key, $branch, "Staff $user", $before, Arr::only($member->toArray(), $fields));
            Activity::notify($user, 'Your staff account settings changed.', '/account');
            Activity::staff($branch, 'staff.view', 'Staff account settings changed.', '/admin/access');
        });

        return back()->with('success', 'Team updated.');
    }

    private function assign(Request $request, User $member): void
    {
        $data = $request->validate(['role_id' => 'required|integer', 'assign' => 'required|boolean']);
        $key = $data['assign'] ? 'roles.assign' : 'roles.revoke';
        $branch = Access::requireBranch($request, $key);
        Gate::authorize('manage', [$member, $branch, $key]);
        $role = (int) $data['role_id'];
        $row = ['user_id' => $member->id, 'branch_id' => $branch, 'role_id' => $role];
        if ($data['assign']) {
            abort_unless(Grants::assignable($request->user(), $branch, $role), 403);
            $changed = DB::table('branch_roles')->insertOrIgnore($row);
        } else {
            $changed = DB::table('branch_roles')->where($row)->delete();
            if (! DB::table('branch_roles')->where('user_id', $member->id)->where('branch_id', $branch)->exists()) {
                DB::table('branches')->where('id', $branch)->where('manager_id', $member->id)->update(['manager_id' => null]);
            }
        }
        if ($changed) {
            Activity::record($key, $branch, "Staff $member->id", $data['assign'] ? [] : $row, $data['assign'] ? $row : []);
            Activity::notify($member->id, 'Your branch assignments changed.', '/account');
        }
    }
}
