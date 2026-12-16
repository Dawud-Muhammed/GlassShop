<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;

class AlignMigrations extends Command
{
    protected $signature = 'luma:align-migrations {--pretend : Validate without changing the history}';

    protected $description = 'Replace the original nine migration names with their per-table equivalents';

    // Use an exact list so no later migration can be marked as already run.
    private const REPLACEMENTS = [
        '0001_01_01_000000_create_users_table' => [
            '0001_01_01_000010_create_users_table',
            '0001_01_01_000011_create_password_reset_tokens_table',
            '0001_01_01_000012_create_sessions_table',
        ],
        '0001_01_01_000001_create_cache_table' => [
            '0001_01_01_000020_create_cache_table',
            '0001_01_01_000021_create_cache_locks_table',
        ],
        '0001_01_01_000002_create_jobs_table' => [
            '0001_01_01_000030_create_jobs_table',
            '0001_01_01_000031_create_job_batches_table',
            '0001_01_01_000032_create_failed_jobs_table',
        ],
        '2026_12_15_000010_create_optical_shop_tables' => [
            '2026_12_15_000011_create_frames_table',
            '2026_12_15_000012_create_orders_table',
            '2026_12_15_000013_create_order_items_table',
        ],
        '2026_12_15_000020_create_shop_settings_table' => [
            '2026_12_15_000021_create_shop_settings_table',
            '2026_12_15_000022_initialize_shop_settings',
        ],
        '2026_12_16_000001_create_staff_access' => [
            '2026_12_16_010001_add_staff_access_columns_to_users_table',
            '2026_12_16_010002_create_branches_table',
            '2026_12_16_010003_create_permissions_table',
            '2026_12_16_010004_create_roles_table',
            '2026_12_16_010005_create_role_permissions_table',
            '2026_12_16_010006_create_branch_roles_table',
            '2026_12_16_010007_create_invitations_table',
            '2026_12_16_010008_backfill_staff_access',
        ],
        '2026_12_16_000002_create_catalog' => [
            '2026_12_16_020001_add_content_and_icon_to_shop_settings_table',
            '2026_12_16_020002_create_catalog_fields_table',
            '2026_12_16_020003_create_products_table',
            '2026_12_16_020004_add_catalog_columns_to_frames_table',
            '2026_12_16_020005_backfill_products_from_frames',
            '2026_12_16_020006_require_product_and_selling_price_on_frames_table',
            '2026_12_16_020007_populate_catalog_fields',
            '2026_12_16_020008_create_frame_media_table',
        ],
        '2026_12_16_000003_branch_stock' => [
            '2026_12_16_030001_add_branch_to_orders_table',
            '2026_12_16_030002_backfill_order_branches',
            '2026_12_16_030003_require_branch_on_orders_table',
            '2026_12_16_030004_create_stock_levels_table',
            '2026_12_16_030005_create_suppliers_table',
            '2026_12_16_030006_create_stock_movements_table',
            '2026_12_16_030007_create_transfers_table',
            '2026_12_16_030008_create_audits_table',
            '2026_12_16_030009_create_notifications_table',
            '2026_12_16_030010_backfill_branch_stock',
        ],
        '2026_12_16_000004_connect_order_workflow' => [
            '2026_12_16_040001_add_payment_hours_to_branches_table',
            '2026_12_16_040002_add_variant_to_order_items_table',
            '2026_12_16_040003_add_workflow_to_orders_table',
            '2026_12_16_040004_create_order_events_table',
            '2026_12_16_040005_create_order_quotes_table',
            '2026_12_16_040006_create_payment_methods_table',
            '2026_12_16_040007_create_payments_table',
            '2026_12_16_040008_create_refunds_table',
            '2026_12_16_040009_create_prescription_reviews_table',
            '2026_12_16_040010_create_handovers_table',
            '2026_12_16_040011_create_order_returns_table',
            '2026_12_16_040012_backfill_legacy_orders',
            '2026_12_16_040013_enforce_workflow_stages_on_orders_table',
        ],
    ];

    public function handle(): int
    {
        $table = config('database.migrations.table');

        if (! Schema::hasTable($table)) {
            $this->info('No migration history to update.');

            return self::SUCCESS;
        }

        try {
            return DB::transaction(function () use ($table): int {
                $history = DB::table($table)->lockForUpdate()->get();
                $original = $history->whereIn('migration', array_keys(self::REPLACEMENTS));
                if ($original->isEmpty()) {
                    $this->info('No original migration names remain.');

                    return self::SUCCESS;
                }

                if ($original->duplicates('migration')->isNotEmpty()
                    || $history->whereIn('migration', array_merge(...array_values(self::REPLACEMENTS)))->isNotEmpty()) {
                    throw new LogicException('Mixed or duplicate migration names. Check the migration history before continuing.');
                }

                $rows = [];
                foreach ($original as $entry) {
                    foreach (self::REPLACEMENTS[$entry->migration] as $name) {
                        if (! is_file(database_path("migrations/{$name}.php"))) {
                            throw new LogicException("Missing replacement migration {$name}.");
                        }

                        if (preg_match('/_create_(.+)_table$/', $name, $match) && ! Schema::hasTable($match[1])) {
                            throw new LogicException("Missing table {$match[1]} for {$entry->migration}.");
                        }

                        $rows[] = ['migration' => $name, 'batch' => $entry->batch];
                    }
                }

                if (! $this->option('pretend')) {
                    DB::table($table)->whereIn('id', $original->pluck('id'))->delete();
                    DB::table($table)->insert($rows);
                }

                $action = $this->option('pretend') ? 'Would replace' : 'Replaced';
                $this->info("{$action} {$original->count()} migration records with ".count($rows).' in their original batches.');

                return self::SUCCESS;
            });
        } catch (LogicException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        }
    }
}
