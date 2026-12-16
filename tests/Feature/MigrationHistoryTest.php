<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class MigrationHistoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_history_alignment_preserves_batches_and_is_safe_to_repeat(): void
    {
        // Recreate the migration log of a shop upgraded in three batches.
        $names = [
            '0001_01_01_000000_create_users_table' => 1,
            '0001_01_01_000001_create_cache_table' => 1,
            '0001_01_01_000002_create_jobs_table' => 1,
            '2026_12_15_000010_create_optical_shop_tables' => 1,
            '2026_12_15_000020_create_shop_settings_table' => 2,
            '2026_12_16_000001_create_staff_access' => 3,
            '2026_12_16_000002_create_catalog' => 3,
            '2026_12_16_000003_branch_stock' => 3,
            '2026_12_16_000004_connect_order_workflow' => 3,
        ];
        DB::table('migrations')->delete();
        foreach ($names as $migration => $batch) {
            DB::table('migrations')->insert(compact('migration', 'batch'));
        }

        $this->artisan('luma:align-migrations --pretend')->assertSuccessful();
        $this->assertSame($names, DB::table('migrations')->orderBy('id')->pluck('batch', 'migration')->all());

        $this->artisan('luma:align-migrations')->assertSuccessful();
        $after = DB::table('migrations')->orderBy('migration')->get();
        $expected = [];
        foreach (['0001_01_01_*' => 1, '2026_12_15_00001*' => 1, '2026_12_15_00002*' => 2, '2026_12_16_0[1-4]*' => 3] as $pattern => $batch) {
            foreach (glob(database_path("migrations/{$pattern}.php")) as $file) {
                $expected[basename($file, '.php')] = $batch;
            }
        }
        $this->assertSame($expected, $after->pluck('batch', 'migration')->all());
        $this->artisan('luma:align-migrations')->assertSuccessful();
        $this->assertEquals($after, DB::table('migrations')->orderBy('migration')->get());
    }

    public function test_mixed_original_and_split_names_leave_history_untouched(): void
    {
        DB::table('migrations')->insert(['migration' => '2026_12_16_000003_branch_stock', 'batch' => 4]);
        $before = DB::table('migrations')->orderBy('id')->get();

        $this->artisan('luma:align-migrations')->assertFailed();
        $this->assertEquals($before, DB::table('migrations')->orderBy('id')->get());
    }
}
