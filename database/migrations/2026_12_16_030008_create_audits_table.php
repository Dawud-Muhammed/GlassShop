<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('audits', function (Blueprint $table): void {
            $table->id()->primary('audits_pkey');
            $table->foreignId('branch_id')->constrained('branches', indexName: 'audits_branch_id_fkey');
            $table->foreignId('actor_id')->nullable()->constrained('users', indexName: 'audits_actor_id_fkey');
            $table->text('action');
            $table->text('subject');
            $table->jsonb('prior');
            $table->jsonb('changes');
            $table->jsonb('context');
            $table->timestamp('created_at')->precision(null);

            $table->index(['branch_id', 'created_at'], 'audit_history');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audits');
    }
};
