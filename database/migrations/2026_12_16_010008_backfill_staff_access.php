<?php

use App\Shop\Access;
use Database\Seeders\PermissionSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    private const LEGACY_ROLE = 'Shop desk';

    private const LEGACY_DESCRIPTION = 'Access carried forward from the original shop.';

    private const LEGACY_PERMISSIONS = [
        'orders.view',
        'orders.prepare',
        'orders.mark_ready',
        'orders.complete',
        'orders.cancel',
        'inventory.view',
        'inventory.adjust',
        'reports.view',
        'notifications.view',
    ];

    public function up(): void
    {
        // PostgreSQL cannot return the new role and branch IDs during migrate --pretend.
        if (DB::connection()->pretending()) {
            return;
        }

        (new PermissionSeeder)->run();

        // Replaying this migration must never grant the legacy role to newly invited staff.
        if (DB::table('branches')->exists()) {
            return;
        }

        $now = now();
        $branch = DB::table('branches')->insertGetId([
            'name' => 'Bahir Dar',
            'code' => 'MAIN',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $staff = DB::table('users')->select('id')->where('role', 'staff');
        if (! $staff->exists()) {
            return;
        }

        $role = DB::table('roles')->insertGetId([
            'name' => self::LEGACY_ROLE,
            'description' => self::LEGACY_DESCRIPTION,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('role_permissions')->insert(array_map(
            fn (string $permission): array => ['role_id' => $role, 'permission' => $permission],
            self::LEGACY_PERMISSIONS
        ));

        $staff->chunkById(500, function (Collection $users) use ($branch, $role): void {
            DB::table('branch_roles')->insert($users->map(fn (object $user): array => [
                'branch_id' => $branch,
                'user_id' => $user->id,
                'role_id' => $role,
            ])->all());
        });
    }

    public function down(): void
    {
        // Only undo the initial setup. Live locations, invitations and edited roles must
        // survive an isolated rollback and must not be recreated with default grants.
        $branch = DB::table('branches')
            ->where(['code' => 'MAIN', 'name' => 'Bahir Dar', 'pickup' => true, 'active' => true])
            ->whereNull(['manager_id', 'address', 'phone', 'hours'])
            ->whereColumn('created_at', 'updated_at')
            ->value('id');

        if (! $branch || DB::table('branches')->count() !== 1 || DB::table('invitations')->exists()) {
            return;
        }

        $roles = DB::table('roles')->whereColumn('created_at', 'updated_at')->where('archived', false);
        $templates = (clone $roles)->whereColumn('name', 'template')->whereNull('description')
            ->whereIn('template', ['Owner', 'Branch Manager', 'Cashier', 'Inventory Manager', 'Sales Assistant', 'Optician'])
            ->pluck('id');
        $legacy = $roles->whereNull('template')->where('name', self::LEGACY_ROLE)
            ->where('description', self::LEGACY_DESCRIPTION)->value('id');

        if ($legacy) {
            $templates->push($legacy);
        }

        if (DB::table('roles')->count() !== $templates->count()
            || DB::table('branch_roles')->when($legacy, fn ($query) => $query->where('role_id', '<>', $legacy))->exists()) {
            return;
        }

        if ($legacy) {
            DB::table('branch_roles')->where('branch_id', $branch)->where('role_id', $legacy)->delete();
        }
        DB::table('role_permissions')->whereIn('role_id', $templates)->delete();
        DB::table('roles')->whereIn('id', $templates)->delete();
        DB::table('permissions')->whereIn('key', Access::catalogue())->delete();
        DB::table('branches')->where('id', $branch)->delete();
    }
};
