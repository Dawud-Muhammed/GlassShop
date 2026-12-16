<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('role_permissions', function (Blueprint $table): void {
            $table->foreignId('role_id');
            $table->string('permission', 80);

            $table->primary(['role_id', 'permission'], 'role_permissions_pkey');
            $table->foreign('role_id', 'role_permissions_role_id_foreign')->references('id')->on('roles');
            $table->foreign('permission', 'role_permissions_permission_foreign')->references('key')->on('permissions');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('role_permissions');
    }
};
