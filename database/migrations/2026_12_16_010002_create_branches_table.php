<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branches', function (Blueprint $table): void {
            $table->id()->primary('branches_pkey');
            $table->string('name', 100);
            $table->string('code', 20);
            $table->string('address')->nullable();
            $table->string('phone', 32)->nullable();
            $table->string('hours')->nullable();
            $table->foreignId('manager_id')->nullable();
            $table->boolean('pickup')->default(true);
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->foreign('manager_id', 'branches_manager_id_foreign')->references('id')->on('users');
            $table->unique('code', 'branches_code_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('branches');
    }
};
