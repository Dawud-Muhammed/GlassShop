<?php

namespace Database\Seeders;

use App\Shop\Access;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class PermissionSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            $keys = Access::catalogue();
            DB::table('permissions')->insertOrIgnore(array_map(fn ($key) => ['key' => $key], $keys));
            $templates = [
                'Owner' => $keys,
                'Branch Manager' => array_diff($keys, ['branches.create', 'branches.deactivate', 'settings.update', 'settings.finance', 'settings.restore', 'seo.view', 'seo.manage', 'seo.publish', 'analytics.manage', 'content.manage', 'payments.manage', 'reports.consolidate', 'prescriptions.download', 'prescriptions.review']),
                'Cashier' => ['orders.view', 'customers.view', 'orders.complete', 'payments.view', 'payments.verify', 'payments.reject', 'payments.download', 'refunds.view', 'notifications.view'],
                'Inventory Manager' => array_filter($keys, fn ($k) => in_array(explode('.', $k)[0], ['inventory', 'products', 'transfers', 'categories', 'media', 'attributes', 'notifications'])),
                'Sales Assistant' => ['products.view', 'inventory.view', 'orders.view', 'orders.accept', 'orders.reject', 'orders.quote', 'customers.view', 'notifications.view'],
                'Optician' => ['orders.view', 'orders.prepare', 'orders.mark_ready', 'prescriptions.view', 'prescriptions.review', 'prescriptions.download', 'notifications.view'],
            ];
            foreach ($templates as $name => $actions) {
                $role = DB::table('roles')->where('template', $name)->first();
                if ($role && $name !== 'Owner') {
                    continue;
                }
                $id = $role?->id ?? DB::table('roles')->insertGetId([
                    'template' => $name, 'name' => $name, 'protected' => $name === 'Owner', 'created_at' => now(), 'updated_at' => now(),
                ]);
                if ($name === 'Owner') {
                    DB::table('roles')->where('id', $id)->update(['protected' => true, 'archived' => false]);
                }
                DB::table('role_permissions')->insertOrIgnore(array_values(array_map(fn ($key) => ['role_id' => $id, 'permission' => $key], $actions)));
            }
        });
    }
}
