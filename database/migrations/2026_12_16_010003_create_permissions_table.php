<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('permissions', function (Blueprint $table): void {
            $table->string('key', 80);

            $table->primary('key', 'permissions_pkey');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('permissions');
    }
};
