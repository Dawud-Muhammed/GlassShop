<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use LogicException;
use Tests\TestCase;

final class LegacyMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_rolling_back_the_stock_import_leaves_seeded_openings_alone(): void
    {
        $this->seed();
        $movements = DB::table('stock_movements')->orderBy('id')->get();
        $levels = DB::table('stock_levels')->orderBy('frame_id')->get();
        $this->assertNotEmpty($movements);

        $import = require database_path('migrations/2026_12_16_030010_backfill_branch_stock.php');
        $import->down();
        $import->up();

        $this->assertEquals($movements, DB::table('stock_movements')->orderBy('id')->get());
        $this->assertEquals($levels, DB::table('stock_levels')->orderBy('frame_id')->get());
    }

    public function test_rollback_stops_before_discarding_new_payment_details(): void
    {
        DB::table('payment_methods')->insert([
            'branch_id' => DB::table('branches')->value('id'),
            'provider' => 'Test', 'holder' => 'Shop', 'account' => '123',
            'instructions' => 'Testing only', 'created_at' => now(),
        ]);

        $migration = require database_path('migrations/2026_12_16_040013_enforce_workflow_stages_on_orders_table.php');
        try {
            $migration->down();
            $this->fail('Rollback should have refused to discard payment details.');
        } catch (LogicException $error) {
            $this->assertStringContainsString('payment_methods', $error->getMessage());
        }

        $this->assertDatabaseCount('payment_methods', 1);
        $this->assertTrue(DB::table('pg_constraint')->where('conname', 'order_stage')
            ->whereRaw("conrelid = 'orders'::regclass")->exists());
    }

    public function test_open_reservations_and_collected_orders_survive_upgrade_rollback_and_replay(): void
    {
        // Rehearse on a temporary schema inside the disposable test transaction.
        DB::statement('CREATE SCHEMA previous_version');
        DB::statement('SET LOCAL search_path TO previous_version');
        $run = function (string $pattern): void {
            foreach (glob(database_path("migrations/$pattern.php")) as $file) {
                (require $file)->up();
            }
        };
        $run('0001*');
        $run('2026_12_15*');
        $user = DB::table('users')->insertGetId(['role' => 'customer', 'name' => 'Customer', 'email' => 'one@example.test', 'password' => 'unused']);
        $staff = DB::table('users')->insertGetId(['role' => 'staff', 'name' => 'Staff', 'email' => 'staff@example.test', 'password' => 'unused']);
        $frame = DB::table('frames')->insertGetId(['sku' => 'SKU-1', 'name' => 'Legacy', 'shape' => 'round', 'color' => '#112233', 'finish' => 'Blue',
            'price' => 15000, 'stock' => 11, 'material' => 'Metal', 'fit' => '51–19–145', 'description' => 'Original']);
        foreach (['placed', 'ready', 'collected', 'cancelled'] as $status) {
            $id = DB::table('orders')->insertGetId(['number' => $status, 'status' => $status, 'user_id' => $user,
                'name' => 'Customer', 'phone' => '0900000000', 'total' => 24000, 'checkout_token' => Str::uuid(),
                'prescription_path' => 'original.pdf', 'created_at' => now()->subDays(10), 'updated_at' => now()->subDay()]);
            DB::table('order_items')->insert(['order_id' => $id, 'frame_id' => $frame, 'quantity' => 2, 'price' => 12000, 'sku' => 'SKU-1', 'name' => 'Snapshot']);
        }
        $run('2026_12_16_0[1-4]*');
        $this->assertDatabaseHas('frames', ['id' => $frame, 'stock' => 11, 'price' => 15000, 'selling_price' => 15000, 'bridge_width' => 19]);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $frame, 'physical' => 15, 'reserved' => 4, 'available' => 11]);
        $this->assertDatabaseHas('branch_roles', ['user_id' => $staff]);
        $this->assertDatabaseCount('stock_movements', 3);
        $this->assertDatabaseCount('order_items', 4);
        $this->assertDatabaseHas('orders', ['number' => 'collected', 'status' => 'completed', 'paid' => 24000, 'prescription_path' => 'original.pdf']);
        $this->assertDatabaseHas('orders', ['number' => 'cancelled', 'status' => 'cancelled', 'paid' => 0]);
        $this->assertDatabaseHas('orders', ['number' => 'placed', 'status' => 'requested']);
        $this->assertDatabaseHas('orders', ['number' => 'ready', 'status' => 'accepted', 'expires_at' => null]);
        $this->assertDatabaseHas('order_items', ['name' => 'Snapshot', 'price' => 12000]);

        foreach (array_reverse(glob(database_path('migrations/2026_12_16_0[1-4]*.php'))) as $file) {
            (require $file)->down();
        }

        $this->assertFalse(Schema::hasTable('stock_levels'));
        $this->assertFalse(Schema::hasTable('products'));
        $this->assertFalse(Schema::hasTable('branches'));
        $this->assertFalse(Schema::hasColumn('orders', 'branch_id'));
        $this->assertFalse(Schema::hasColumn('users', 'session_version'));
        $this->assertDatabaseHas('frames', ['id' => $frame, 'stock' => 11, 'price' => 15000]);
        $this->assertDatabaseHas('users', ['id' => $staff, 'role' => 'staff']);
        $this->assertDatabaseCount('order_items', 4);
        foreach (['placed', 'ready', 'collected', 'cancelled'] as $status) {
            $this->assertDatabaseHas('orders', ['number' => $status, 'status' => $status, 'total' => 24000]);
        }

        $run('2026_12_16_0[1-4]*');
        $this->assertDatabaseCount('products', 1);
        $this->assertDatabaseCount('branch_roles', 1);
        $this->assertDatabaseCount('order_quotes', 4);
        $this->assertDatabaseCount('order_events', 4);
        $this->assertDatabaseCount('stock_movements', 3);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $frame, 'physical' => 15, 'reserved' => 4, 'available' => 11]);
    }
}
