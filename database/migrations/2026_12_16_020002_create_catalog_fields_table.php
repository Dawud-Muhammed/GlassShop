<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('catalog_fields', function (Blueprint $table): void {
            $table->id()->primary('catalog_fields_pkey');
            $table->string('key');
            $table->string('label');
            $table->jsonb('choices');

            $table->unique('key', 'catalog_fields_key_unique');
            $table->unique('label', 'catalog_fields_label_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('catalog_fields');
    }
};
