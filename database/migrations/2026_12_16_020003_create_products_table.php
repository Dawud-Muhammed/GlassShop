<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table): void {
            $table->id()->primary('products_pkey');
            $table->string('slug');
            $table->string('status', 255)->default('draft');
            $table->string('name');
            $table->text('description');
            $table->string('brand')->nullable();
            $table->string('manufacturer')->nullable();
            $table->string('category')->nullable();
            $table->string('collection')->nullable();
            $table->string('silhouette');
            $table->string('material');
            $table->string('warranty')->nullable();
            $table->string('uv')->nullable();
            $table->boolean('prescription')->nullable();
            $table->jsonb('specifications')->default('{}');
            $table->timestamps();

            $table->unique('slug', 'products_slug_unique');
            $table->index('status', 'products_status_index');
        });

        DB::statement(<<<'SQL'
            ALTER TABLE products ADD CONSTRAINT products_status_check
            CHECK (status IN ('draft', 'published', 'archived'))
            SQL);
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
