<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table): void {
            $table->integer('payment_hours')->default(48);
        });

        DB::statement('ALTER TABLE branches ADD CONSTRAINT branches_payment_hours_check CHECK (payment_hours BETWEEN 1 AND 720)');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE branches DROP CONSTRAINT branches_payment_hours_check');

        Schema::table('branches', function (Blueprint $table): void {
            $table->dropColumn('payment_hours');
        });
    }
};
