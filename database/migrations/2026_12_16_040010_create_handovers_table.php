<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('handovers', function (Blueprint $table): void {
            $table->id()->primary('handovers_pkey');
            $table->foreignId('order_id')->constrained('orders', indexName: 'handovers_order_id_fkey');
            $table->foreignId('branch_id')->constrained('branches', indexName: 'handovers_branch_id_fkey');
            $table->foreignId('actor_id')->constrained('users', indexName: 'handovers_actor_id_fkey');
            $table->text('collector');
            $table->text('collector_type');
            $table->boolean('checked');
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->precision(null);

            $table->unique('order_id', 'handovers_order_id_key');
        });

        DB::statement('ALTER TABLE handovers ADD CONSTRAINT handovers_checked_check CHECK (checked)');
    }

    public function down(): void
    {
        Schema::dropIfExists('handovers');
    }
};
