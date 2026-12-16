<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Hidden(['checkout_token', 'prescription_path', 'pickup_secret'])]
class Order extends Model
{
    public const OPEN = ['requested', 'accepted', 'confirmed', 'preparing', 'ready'];

    protected $appends = ['has_prescription'];

    protected function casts(): array
    {
        return ['terms' => 'array', 'expires_at' => 'datetime', 'completed_at' => 'datetime', 'pickup_secret' => 'encrypted', 'cancel_pending' => 'boolean'];
    }

    public function getHasPrescriptionAttribute(): bool
    {
        return $this->prescription_path !== null;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }
}
