<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $branch = DB::table('branches')->min('id');
        DB::table('orders')->whereNull('branch_id')->update(['branch_id' => $branch]);
    }

    public function down(): void
    {
        $branch = DB::table('branches')->min('id');
        DB::table('orders')->where('branch_id', $branch)->update(['branch_id' => null]);
    }
};
