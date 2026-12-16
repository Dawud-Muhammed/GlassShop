<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('frames', function (Blueprint $table): void {
            $table->foreignId('product_id')->nullable(false)->change();
            $table->bigInteger('selling_price')->nullable(false)->change();
        });
    }

    public function down(): void
    {
        Schema::table('frames', function (Blueprint $table): void {
            $table->foreignId('product_id')->nullable()->change();
            $table->bigInteger('selling_price')->nullable()->change();
        });
    }
};
