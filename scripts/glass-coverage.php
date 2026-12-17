<?php

// Run from glass-coverage.sh. A copied baseline can be the working directory.
use App\Models\Frame;
use App\Models\Order;
use App\Models\User;
use App\Shop\Branding;
use App\Shop\Inventory;
use App\Shop\OrderFiles;
use App\Shop\OrderPricing;
use App\Shop\OrderWorkflow;
use App\Shop\PublicPages;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
$root = getenv('DB_HOST');
if (! $app->environment('testing') || ! preg_match('~^/tmp/tmp\.[A-Za-z0-9]+$~D', $root)
    || storage_path() !== "$root/storage" || config('database.default') !== 'pgsql'
    || config('database.connections.pgsql.host') !== $root
    || config('database.connections.pgsql.database') !== 'glass_coverage'
    || config('app.url') !== 'http://127.0.0.1:8106' || config('mail.default') !== 'array'
    || config('session.driver') !== 'database' || config('queue.default') !== 'database'
    || ! getenv('COVERAGE_PASSWORD')) {
    throw new RuntimeException('Unsafe fixture configuration');
}
$db = DB::selectOne("select current_database() as db, current_setting('data_directory') as dir, inet_server_addr() as ip");
if ($db->db !== 'glass_coverage' || $db->dir !== "$root/data" || $db->ip !== null) {
    throw new RuntimeException('Unexpected database server');
}
if (($argv[1] ?? null) === 'verify') {
    echo "Verified local PostgreSQL socket, isolated storage, database queue and array mail.\n";
    exit;
}
if (($argv[1] ?? null) !== 'prepare' || User::exists()) {
    throw new RuntimeException('Expected an unused fixture');
}
if (getenv('COVERAGE_SETUP') === '1') {
    // This synthetic installation has no users or data beyond the sample seed.
    Branding::settings()->update(['content->onboarding' => 1]);
}
$branch = DB::table('branches')->orderBy('id')->firstOrFail();
$users = [];
foreach (['owner' => 'Owner', 'customer' => 'Customer', 'other' => 'Customer',
    'optician' => 'Optician', 'cashier' => 'Cashier', 'inventory' => 'Inventory Manager',
    'sales' => 'Sales Assistant', 'manager' => 'Branch Manager'] as $handle => $template) {
    $user = User::forceCreate([
        'role' => match ($template) {
            'Owner' => 'owner', 'Customer' => 'customer', default => 'staff'
        },
        'email' => "$handle@example.test", 'password' => getenv('COVERAGE_PASSWORD'),
        'name' => $handle === 'customer' ? 'Amina Ali' : 'Sample '.$template,
    ]);
    if ($user->role === 'staff') {
        DB::table('branch_roles')->insert(['branch_id' => $branch->id, 'user_id' => $user->id,
            'role_id' => DB::table('roles')->where('template', $template)->value('id')]);
    }
    $users[$handle] = $user;
}
DB::table('branches')->where('id', $branch->id)->update([
    'manager_id' => $users['manager']->id, 'hours' => 'Monday to Saturday, 9 am to 6 pm',
    'address' => '14 Example Walk', 'phone' => '+251900000000',
]);
DB::table('branches')->insert(['name' => 'Lake Studio', 'code' => 'LAKE', 'address' => '27 Example Street', 'hours' => 'Weekdays, 9 am to 5 pm']);
$branch = DB::table('branches')->find($branch->id);
DB::table('products')->where('id', '<=', 3)->update(['collection' => 'Everyday']);
$method = DB::table('payment_methods')->insertGetId([
    'provider' => 'Example bank', 'holder' => 'Example shop', 'account' => '00001234',
    'branch_id' => $branch->id, 'instructions' => 'Use the order number as your reference.', 'created_at' => now(),
]);
$files = new OrderFiles;
$document = fn ($n) => UploadedFile::fake()->createWithContent('sample.pdf', "%PDF-1.4\n% Synthetic fixture $n\n%%EOF");
$customer = $users['customer'];
$settings = Branding::details($branch->id);
$terms = OrderPricing::terms($branch, $settings) + ['lens' => $settings['lens_options'][0]];
$stages = ['collected', 'payment', 'optical', 'quote', 'requested', 'accepted', 'ready'];
$extraFrames = [];
if (getenv('COVERAGE_LARGE') === '1') {
    $example = Frame::firstOrFail()->only(['shape', 'color', 'finish', 'sun', 'material', 'fit', 'description', 'price']);
    for ($index = 1; $index <= 120; $index++) {
        $extraFrames[count($stages)] = Frame::create($example + [
            'name' => 'Studio '.sprintf('%03d', $index), 'sku' => 'SAMPLE-'.sprintf('%03d', $index),
            'active' => true, 'stock' => 8,
        ])->id;
        $stages[] = $index <= 6 ? 'payment' : 'requested';
    }
}
foreach ($stages as $i => $stage) {
    DB::transaction(function () use ($users, $customer, $i, $stage, $document, $files, $branch, $terms, $method, $extraFrames) {
        auth()->setUser($customer);
        $frame = Frame::findOrFail($extraFrames[$i] ?? ($i + 2));
        $o = Order::forceCreate([
            'user_id' => $customer->id, 'number' => 'LU-TEST-'.($i + 1), 'checkout_token' => Str::uuid(),
            'name' => $customer->name, 'phone' => '+251900000000',
            'status' => 'requested', 'branch_id' => $branch->id, 'branch_name' => $branch->name,
            'total' => $frame->price, 'terms' => $terms, 'fulfillment' => 'pickup',
            'prescription_path' => $stage === 'optical' ? $files->put('prescriptions', $document($i)) : null,
            'rx_status' => $stage === 'optical' ? 'submitted' : null,
        ])->refresh();
        $o->items()->create(['frame_id' => $frame->id, 'sku' => $frame->sku, 'name' => $frame->name,
            'variant' => $frame->only(['color_name', 'finish', 'fit', 'lens_width', 'bridge_width', 'temple_length']),
            'price' => $frame->price, 'quantity' => 1]);
        DB::table('order_quotes')->insert(['order_id' => $o->id, 'charges' => '[]', 'total' => $frame->price,
            'status' => 'accepted', 'actor_id' => $customer->id, 'created_at' => now(), 'decided_at' => now()]);
        Inventory::order($o, 'reserve');
        OrderWorkflow::record($o, 'requested');
        $act = function ($actor, $action, $fields = [], $attachment = []) use ($o, $files, $users) {
            auth()->setUser($users[$actor]);
            $r = Request::create('/', 'POST', ['revision' => $o->revision] + $fields, [], $attachment);
            $r->setUserResolver(fn () => $users[$actor]);
            OrderWorkflow::change($o, $action, $r, $files);
        };
        if ($stage === 'quote') {
            $act('sales', 'quote', ['charges' => [['label' => 'Lens fitting', 'amount' => 12500]]]);
        }
        if (! in_array($stage, ['collected', 'ready', 'accepted', 'payment'])) {
            return;
        }
        $act('sales', 'accept');
        if ($stage === 'accepted') {
            return;
        }
        $fields = ['method_id' => $method, 'reference' => 'DEMO'.($i + 1), 'amount' => $frame->price, 'payment_date' => today()->toDateString()];
        $act('customer', 'pay', $fields, ['evidence' => $document($i)]);
        if ($stage === 'payment') {
            return;
        }
        $act('cashier', 'review_payment');
        $act('cashier', 'verify_payment', $fields + ['matched' => 1, 'account' => '00001234']);
        $act('optician', 'prepare');
        $act('optician', 'mark_ready', ['checked' => 1]);
        if ($stage === 'collected') {
            $act('cashier', 'complete', ['checked' => 1, 'collector' => $customer->name, 'code' => $o->pickup_secret]);
        }
    });
}
auth()->forgetUser();
file_put_contents("$root/fixture.json", json_encode([
    'products' => DB::table('products')->count(), 'orders' => Order::count(),
    'collection' => array_key_first(PublicPages::collections()), 'branch' => $branch->id,
    'product' => Frame::findOrFail(1)->product->slug, 'receipt' => DB::table('payments')->where('order_id', 1)->value('id'),
    'today' => today()->toDateString(), 'manifest' => hash_file('sha256', public_path('build/manifest.json')),
]));
foreach ([403, 404, 419, 429, 500, 503] as $status) {
    file_put_contents("$root/error-$status.html", view('errors.minimal', ['exception' => new HttpException($status)])->render());
}
file_put_contents("$root/account.html", view('mail.account', [
    'settings' => $settings, 'shop' => $settings['name'], 'intro' => '', 'copy' => 'You have been invited to join the shop team.',
    'title' => 'Activate account', 'url' => url('/staff/activate'),
])->render());
file_put_contents("$root/update.html", view('mail.update', [
    'settings' => $settings, 'prefs' => Branding::mail(), 'brand' => $settings['name'],
    'branch' => $branch->name, 'notice' => DB::table('notifications')->where('user_id', $users['cashier']->id)->firstOrFail(),
])->render());
