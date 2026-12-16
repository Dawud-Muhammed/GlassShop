<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('catalog_fields')->insertOrIgnore($this->defaults());
    }

    public function down(): void
    {
        // Preserve user-created fields and any changes to a default field.
        foreach ($this->defaults() as $field) {
            DB::table('catalog_fields')->where($field)->delete();
        }
    }

    private function defaults(): array
    {
        $materials = DB::table('frames')->distinct()->pluck('material');
        $finishes = DB::table('frames')->distinct()->pluck('finish');

        $fields = [
            'brand' => ['Brand', []],
            'category' => ['Category', ['Eyeglasses', 'Sunglasses']],
            'collection' => ['Collection', []],
            'silhouette' => ['Shape', ['round', 'square', 'cat-eye', 'aviator']],
            'material' => ['Material', ['Acetate', 'Stainless steel', ...$materials]],
            'color_name' => ['Color', [
                'Forest', 'Tortoise', 'Brushed gold', 'Aubergine', 'Terracotta',
                'Espresso', 'Slate blue', 'Ink', 'Graphite', 'Mulberry', ...$finishes,
            ]],
            'size' => ['Size', ['Small', 'Medium', 'Large']],
        ];

        $rows = [];
        foreach ($fields as $key => [$label, $values]) {
            $rows[] = [
                'key' => $key,
                'label' => $label,
                'choices' => json_encode(array_values(array_unique($values)), JSON_THROW_ON_ERROR),
            ];
        }

        return $rows;
    }
};
