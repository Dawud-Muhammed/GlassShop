<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

class FrameMedia extends Model
{
    public $timestamps = false;

    protected $table = 'frame_media';

    protected $appends = ['dimensions'];

    /** Only advertise widths that this particular optimized source can supply. */
    public function getDimensionsAttribute(): ?array
    {
        if ($this->kind !== 'photo') {
            return null;
        }
        $size = @getimagesize(Storage::disk('local')->path('catalog/'.$this->asset));

        return $size ? [$size[0], $size[1]] : null;
    }
}
