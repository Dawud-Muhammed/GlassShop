<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notifications', function (Blueprint $table): void {
            $table->uuid('id')->primary('notifications_pkey');
            $table->foreignId('user_id')->constrained('users', indexName: 'notifications_user_id_fkey');
            $table->foreignId('branch_id')->nullable()->constrained('branches', indexName: 'notifications_branch_id_fkey');
            $table->text('permission')->nullable();
            $table->text('message');
            $table->text('url');
            $table->timestamp('created_at')->precision(null);
            $table->timestamp('read_at')->precision(null)->nullable();

            $table->index(['user_id', 'branch_id', 'created_at'], 'inbox');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notifications');
    }
};
