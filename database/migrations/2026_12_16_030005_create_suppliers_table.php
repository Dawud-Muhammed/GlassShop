<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('suppliers', function (Blueprint $table): void {
            $table->id()->primary('suppliers_pkey');
            $table->foreignId('branch_id')->constrained('branches', indexName: 'suppliers_branch_id_fkey');
            $table->text('name');
            $table->text('contact')->nullable();

            $table->unique(['branch_id', 'name'], 'suppliers_branch_id_name_key');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('suppliers');
    }
};
