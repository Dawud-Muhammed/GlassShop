<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branch_roles', function (Blueprint $table): void {
            $table->foreignId('branch_id');
            $table->foreignId('user_id');
            $table->foreignId('role_id');

            $table->primary(['branch_id', 'user_id', 'role_id'], 'branch_roles_pkey');
            $table->foreign('branch_id', 'branch_roles_branch_id_foreign')->references('id')->on('branches');
            $table->foreign('user_id', 'branch_roles_user_id_foreign')->references('id')->on('users');
            $table->foreign('role_id', 'branch_roles_role_id_foreign')->references('id')->on('roles');
            $table->index(['user_id', 'branch_id'], 'branch_roles_user_id_branch_id_index');
            $table->index('role_id', 'branch_roles_role_id_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('branch_roles');
    }
};
