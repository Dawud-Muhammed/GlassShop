<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name', 'slug', 'brand', 'manufacturer', 'category', 'collection', 'silhouette', 'material', 'description', 'warranty', 'uv', 'prescription', 'specifications'])]
class Product extends Model
{
    protected function casts(): array
    {
        return ['specifications' => 'array', 'prescription' => 'boolean'];
    }

    public function variants(): HasMany
    {
        return $this->hasMany(Frame::class)->orderBy('id');
    }
}
