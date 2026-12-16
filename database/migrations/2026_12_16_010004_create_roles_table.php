<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('roles', function (Blueprint $table): void {
            $table->id()->primary('roles_pkey');
            $table->string('name', 80);
            $table->string('template', 80)->nullable();
            $table->string('description', 500)->nullable();
            $table->boolean('protected')->default(false);
            $table->boolean('archived')->default(false);
            $table->timestamps();

            $table->unique('name', 'roles_name_unique');
            $table->unique('template', 'roles_template_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('roles');
    }
};
