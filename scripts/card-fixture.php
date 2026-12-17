<?php

use App\Models\Frame;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
$host = getenv('DB_HOST');
$target = DB::selectOne("select current_database() as db,current_setting('data_directory') as dir");
if (! app()->environment('testing') || getenv('SHOP_FIXTURE') !== 'glass_e2e' || $target->db !== 'glass_e2e'
    || ! str_starts_with($host, '/tmp/') || $target->dir !== $host.'/data' ||
    ! str_starts_with(storage_path(), $host.'/') || ! in_array(config('mail.default'), ['array', 'smtp'], true)
    || (config('mail.default') === 'smtp' && config('mail.mailers.smtp.host') !== '127.0.0.1')) {
    throw new RuntimeException('Card fixture requires the isolated browser test cluster.');
}

// Use only the shop's synthetic round-frame illustration. Never import the reference PNG.
DB::transaction(function () {
    $zema = Frame::where('sku', 'LU-009')->sole();
    if (Frame::where('sku', 'TEST-ORBIT-51')->exists()) {
        return;
    }
    $product = $zema->product->replicate();
    $product->name = 'Orbit 01';
    $product->slug = 'test-orbit';
    $product->collection = 'Signature Collection';
    $product->save();
    foreach ([51, 49, 53] as $width) {
        $frame = $zema->replicate();
        $frame->product_id = $product->id;
        $frame->name = $product->name;
        $frame->sku = 'TEST-ORBIT-'.$width;
        $frame->stock = 3;
        $frame->finish = $frame->color_name = 'Midnight Blue';
        $frame->color = '#0a2370';
        $frame->lens_width = $width;
        $frame->fit = $width.'–19–140';
        $frame->selling_price = $frame->price = $width === 49 ? 425000 : 450000;
        $frame->save();
        if ($width !== 49) {
            continue;
        }
        // Simple test images with distinct dimensions/colors identify genuine gallery changes.
        foreach (['front', 'side', 'detail'] as $i => $view) {
            $image = imagecreatetruecolor(480, 200);
            imagefilledrectangle($image, 0, 0, 479, 199, imagecolorallocate($image, 90, 165 + $i * 32, 255));
            imagestring($image, 5, 180, 90, 'Fixture '.$view, imagecolorallocate($image, 0, 20, 90));
            ob_start();
            imagewebp($image);
            $id = (string) Str::uuid();
            Storage::disk('local')->put('catalog/'.$id, ob_get_clean());
            DB::table('frame_media')->insert(['asset' => $id, 'mime' => 'image/webp', 'alt' => 'Fixture '.$view, 'cover' => $i === 0,
                'frame_id' => $frame->id, 'kind' => 'photo', 'position' => $i, 'view' => $view]);
        }
    }
    $sold = $zema->replicate();
    $sold->name = 'Sold out sample';
    $sold->sku = 'TEST-SOLD';
    $sold->product_id = null;
    $sold->stock = 0;
    $sold->save();
});
