<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

#[Fillable(['sku', 'name', 'shape', 'color', 'finish', 'sun', 'price', 'stock', 'active', 'material', 'fit', 'description'])]
#[Hidden(['cost'])]
class Frame extends Model
{
    protected static function booted(): void
    {
        // The existing sample seeder and legacy importers create a single SKU at a time.
        static::creating(function (Frame $frame) {
            if ($frame->product_id) {
                return;
            }
            $product = new Product([
                'name' => $frame->name, 'description' => $frame->description,
                'slug' => Str::slug($frame->name.'-'.$frame->sku),
                'category' => $frame->sun ? 'Sunglasses' : 'Eyeglasses',
                'material' => $frame->material, 'silhouette' => $frame->shape,
            ]);
            $product->status = ($frame->active ?? true) ? 'published' : 'archived';
            $product->save();
            $frame->product_id = $product->id;
            $frame->selling_price = $frame->price;
            $frame->color_name = $frame->finish;
            if (preg_match('/^(\d{2,3})[-–](\d{1,2})[-–](\d{3})$/u', $frame->fit, $parts)) {
                [$frame->lens_width,$frame->bridge_width,$frame->temple_length] = array_slice($parts, 1);
            }
        });
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function media(): HasMany
    {
        return $this->hasMany(FrameMedia::class)->orderBy('position');
    }

    protected function casts(): array
    {
        return [
            'sun' => 'boolean',
            'active' => 'boolean',
            'price' => 'integer',
            'stock' => 'integer',
        ];
    }
}
