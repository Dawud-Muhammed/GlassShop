<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('transfers', function (Blueprint $table): void {
            $table->id()->primary('transfers_pkey');
            $table->foreignId('source_id')->constrained('branches', indexName: 'transfers_source_id_fkey');
            $table->foreignId('destination_id')->constrained('branches', indexName: 'transfers_destination_id_fkey');
            $table->foreignId('frame_id')->constrained('frames', indexName: 'transfers_frame_id_fkey');
            $table->integer('quantity');
            $table->integer('received')->nullable();
            $table->text('status');
            $table->text('reason');
            $table->text('resolution')->nullable();
            $table->uuid('token')->unique('transfers_token_key');
            $table->foreignId('actor_id')->constrained('users', indexName: 'transfers_actor_id_fkey');
            $table->timestamp('created_at')->precision(null);
            $table->timestamp('updated_at')->precision(null);

            $table->index(['destination_id', 'status'], 'incoming');
            $table->index(['source_id', 'status'], 'outgoing');
        });

        // Keep the constraint names already used by existing PostgreSQL installations.
        DB::statement(<<<'SQL'
            ALTER TABLE transfers
                ADD CONSTRAINT transfers_quantity_check CHECK (quantity > 0),
                ADD CONSTRAINT transfers_check CHECK (received BETWEEN 0 AND quantity),
                ADD CONSTRAINT transfers_check1 CHECK (source_id <> destination_id),
                ADD CONSTRAINT transfers_status_check CHECK (
                    status IN ('requested', 'authorized', 'dispatched', 'received', 'short', 'reconciled', 'cancelled', 'rejected')
                )
            SQL);
    }

    public function down(): void
    {
        Schema::dropIfExists('transfers');
    }
};
