<?php

use App\Models\User;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
$root = getenv('DB_HOST');
if (! $app->environment('testing') || ! preg_match('~^/tmp/tmp\.[A-Za-z0-9]+$~D', $root)
    || storage_path() !== "$root/storage" || config('database.default') !== 'pgsql'
    || config('database.connections.pgsql.host') !== $root
    || config('database.connections.pgsql.database') !== 'glass_upload'
    || config('filesystems.disks.local.root') !== "$root/storage/app/private"
    || config('app.url') !== 'http://127.0.0.1:8119' || config('mail.default') !== 'array'
    || config('session.driver') !== 'database' || config('queue.default') !== 'database'
    || ! getenv('UPLOAD_PASSWORD')) {
    throw new RuntimeException('Unsafe upload test configuration.');
}
$db = DB::selectOne("select current_database() as db, current_setting('data_directory') as dir, inet_server_addr() as ip");
if ($db->db !== 'glass_upload' || $db->dir !== "$root/data" || $db->ip !== null) {
    throw new RuntimeException('Unexpected PostgreSQL server.');
}
switch ($argv[1] ?? null) {
    case 'verify':
        echo "Verified isolated PostgreSQL, private files, queue, test mode and array mail.\n";
        break;
    case 'prepare':
        if (User::exists()) {
            throw new RuntimeException('Expected a fresh seed.');
        }
        foreach (['desktop', 'phone', 'owner'] as $name) {
            User::forceCreate([
                'role' => $name === 'owner' ? 'owner' : 'customer',
                'email' => "$name@example.test", 'password' => getenv('UPLOAD_PASSWORD'),
                'name' => 'Sample '.$name,
            ]);
        }
        DB::table('payment_methods')->insert([
            'provider' => 'Test bank', 'holder' => 'Sample shop', 'account' => '00001234',
            'branch_id' => DB::table('branches')->min('id'), 'instructions' => 'Synthetic destination only.', 'created_at' => now(),
        ]);
        break;
    case 'check':
        $orders = (int) $argv[2];
        $payments = (int) $argv[3];
        if (DB::table('orders')->count() !== $orders
            || DB::table('order_items')->count() !== $orders
            || DB::table('stock_movements')->where('type', 'reserve')->count() !== $orders
            || (int) DB::table('stock_levels')->sum('reserved') !== $orders
            || DB::table('payments')->count() !== $payments
            || DB::table('payments')->where('status', 'submitted')->distinct()->count('order_id') !== $payments
            || count(Storage::disk('local')->allFiles('payments')) !== $payments
            || (int) DB::table('orders')->sum('paid') !== 0) {
            throw new RuntimeException('Unexpected order, reservation, proof or credit count.');
        }
        break;
    default:
        throw new RuntimeException('Unknown test phase.');
}
