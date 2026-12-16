<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('frames', function (Blueprint $table): void {
            $table->id()->primary('frames_pkey');
            $table->string('sku')->unique('frames_sku_unique');
            $table->string('name');
            $table->string('shape');
            $table->string('color', 7);
            $table->string('finish');
            $table->boolean('sun')->default(false);
            $table->bigInteger('price');
            $table->integer('stock')->default(0);
            $table->boolean('active')->default(true);
            $table->string('material');
            $table->string('fit');
            $table->text('description');
            $table->timestamps();
        });

        DB::statement("ALTER TABLE frames ADD CONSTRAINT frames_check CHECK (price >= 0 AND stock >= 0 AND shape IN ('round','square','cat-eye','aviator'))");
    }

    public function down(): void
    {
        Schema::dropIfExists('frames');
    }
};
