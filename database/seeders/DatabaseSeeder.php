<?php

namespace Database\Seeders;

use App\Models\Frame;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(PermissionSeeder::class);

        // Prices below are whole birr for readability. Persist integer santim.
        $frames = [
            ['LU-001', 'Tana', 'square', '#173e35', 'Forest', false, 3250, 14, 'Acetate', '51–19–145',
                'A deep green frame with softly rounded corners. Warm metal pins break up the broad line of the temples.'],
            ['LU-002', 'Saba', 'round', '#954b2a', 'Tortoise', false, 2950, 8, 'Acetate', '48–20–140',
                'Amber and chestnut tones follow the curve of a compact round rim. A narrow profile keeps the shape delicate.'],
            ['LU-003', 'Abay', 'aviator', '#b88e50', 'Brushed gold', true, 3950, 9, 'Stainless steel', '57–15–145',
                'A slim double bridge and a long teardrop silhouette. The gold finish catches the light above the dark lenses.'],
            ['LU-004', 'Liya', 'cat-eye', '#251c30', 'Aubergine', false, 3450, 4, 'Acetate', '52–17–140',
                'An upswept corner gives this nearly black frame a little lift. In daylight, the edges show a hint of plum.'],
            ['LU-005', 'Selam', 'round', '#b16654', 'Terracotta', true, 3550, 6, 'Acetate', '50–21–145',
                'A softly polished clay finish surrounds dark circular lenses. The wide bridge leaves a little extra room across the nose.'],
            ['LU-006', 'Bale', 'square', '#302823', 'Espresso', true, 4250, 7, 'Acetate', '55–18–150',
                'A generous square lens set in a dark coffee rim. The longer temples suit a wider fit.'],
            ['LU-007', 'Aster', 'cat-eye', '#954b2a', 'Tortoise', true, 4850, 5, 'Acetate', '54–18–145',
                'A high brow tapers to fine outer points. The warm, mottled pattern frames a pair of smoky lenses.'],
            ['LU-008', 'Mereb', 'aviator', '#2d4354', 'Slate blue', false, 3150, 12, 'Stainless steel', '54–16–140',
                'A pared-back pilot frame with a cool blue outline. Clear lenses keep the double bridge in focus.'],
            ['LU-009', 'Zema', 'round', '#222426', 'Ink', false, 1950, 15, 'Acetate', '47–19–140',
                'A small round frame in polished charcoal. Its narrow fit and even curves make a quiet everyday pair.'],
            ['LU-010', 'Rift', 'aviator', '#222426', 'Graphite', true, 4150, 3, 'Stainless steel', '58–15–145',
                'A dark metal bridge traces the brow above broad, tapered lenses. The widest pilot frame in the collection.'],
            ['LU-011', 'Eden', 'cat-eye', '#6a3d48', 'Mulberry', false, 2750, 10, 'Acetate', '50–17–140',
                'An understated wing in a warm berry finish. Shorter temples and a compact bridge give it a close fit.'],
            ['LU-012', 'Simien', 'square', '#2d4354', 'Slate blue', false, 2550, 11, 'Acetate', '53–18–145',
                'A cool slate frame with an easy rectangular shape. The wider lens balances the strong upper rim.'],
        ];

        foreach ($frames as [$sku, $name, $shape, $color, $finish, $sun, $birr, $stock, $material, $fit, $description]) {
            Frame::firstOrCreate(['sku' => $sku], [
                ...compact('name', 'shape', 'color', 'finish', 'sun', 'stock', 'material', 'fit', 'description'),
                'price' => $birr * 100,
                'active' => true,
            ]);
        }
    }
}
