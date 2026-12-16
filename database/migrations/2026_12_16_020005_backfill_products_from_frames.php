<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        // Keep the original frame IDs for bags, order lines and inventory.
        DB::table('frames')->whereNull('product_id')->chunkById(200, function (Collection $frames): void {
            foreach ($frames as $frame) {
                $productId = DB::table('products')->insertGetId($this->product($frame));

                DB::table('frames')->where('id', $frame->id)->update([
                    'product_id' => $productId,
                    ...$this->variant($frame),
                ]);
            }
        });
    }

    public function down(): void
    {
        // Never detach edited variants or delete a product shared by several SKUs.
        DB::table('frames')->whereNotNull('product_id')->chunkById(200, function (Collection $frames): void {
            foreach ($frames as $frame) {
                $variant = $this->variant($frame);
                $untouched = DB::table('frames')
                    ->where('id', $frame->id)
                    ->where('product_id', $frame->product_id)
                    ->where($variant)
                    ->where('available', true)
                    ->whereNull(['barcode', 'size', 'lens_type', 'lens_color', 'fit_note', 'frame_width', 'lens_height', 'discount_price', 'cost']);

                if (! $untouched->exists() || DB::table('frames')->where('product_id', $frame->product_id)->count() !== 1) {
                    continue;
                }

                $product = DB::table('products')
                    ->where('id', $frame->product_id)
                    ->where($this->product($frame))
                    ->whereNull(['brand', 'manufacturer', 'collection', 'warranty', 'uv', 'prescription'])
                    ->where('specifications', '{}');

                if ($product->exists() && $untouched->update(['product_id' => null, ...array_fill_keys(array_keys($variant), null)])) {
                    $product->delete();
                }
            }
        });
    }

    private function product(object $frame): array
    {
        return [
            'name' => $frame->name,
            'slug' => Str::limit(Str::slug($frame->name), 180, '').'-'.$frame->id,
            'status' => $frame->active ? 'published' : 'archived',
            'description' => $frame->description,
            'silhouette' => $frame->shape,
            'material' => $frame->material,
            'category' => $frame->sun ? 'Sunglasses' : 'Eyeglasses',
            'created_at' => $frame->created_at,
            'updated_at' => $frame->updated_at,
        ];
    }

    private function variant(object $frame): array
    {
        $columns = [
            'selling_price' => $frame->price,
            'color_name' => $frame->finish,
            'lens_width' => null,
            'bridge_width' => null,
            'temple_length' => null,
        ];

        if (preg_match('/^(\d{2,3})[-–](\d{1,2})[-–](\d{3})$/u', $frame->fit, $parts)) {
            $columns['lens_width'] = (int) $parts[1];
            $columns['bridge_width'] = (int) $parts[2];
            $columns['temple_length'] = (int) $parts[3];
        }

        return $columns;
    }
};
