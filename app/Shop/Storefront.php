<?php

namespace App\Shop;

use App\Models\Frame;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class Storefront
{
    public static function listings(): Builder
    {
        return Frame::where('active', true)->where('available', true)
            ->whereHas('product', fn ($query) => $query->where('status', 'published'))
            ->with(['product', 'media']);
    }

    public static function locations(Collection $frames): Collection
    {
        if ($frames->isEmpty()) {
            return $frames;
        }
        $stocks = DB::table('stock_levels as s')->join('branches as b', 'b.id', 's.branch_id')
            ->where('b.active', true)->where('b.pickup', true)->where('s.available', '>', 0)
            ->whereIn('s.frame_id', $frames->pluck('id'))->orderBy('b.name')
            ->get(['s.frame_id', 'b.id', 'b.name'])->groupBy('frame_id');
        foreach ($frames as $frame) {
            $frame->locations = $stocks->get($frame->id, collect())->map(fn ($row) => ['id' => $row->id, 'name' => $row->name])->values();
        }

        return $frames;
    }
}
