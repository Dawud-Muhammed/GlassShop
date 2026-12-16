<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

#[Fillable(['name', 'email', 'password'])]
#[Hidden(['password', 'remember_token', 'session_version'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    protected $attributes = ['role' => 'customer', 'session_version' => 0];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'suspended_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    public function revokeSessions(): void
    {
        // The version also invalidates in-flight sessions that write after deletion.
        $this->remember_token = Str::random(60);
        $this->session_version = (int) $this->session_version + 1;
        $this->save();
        DB::table('sessions')->where('user_id', $this->id)->delete();
    }

    protected static function booted(): void
    {
        static::updating(function (User $user) {
            if ($user->getOriginal('role') === 'owner') {
                abort_if($user->isDirty('role') || $user->suspended_at, 403);
            }
        });
        static::deleting(fn (User $user) => abort_if($user->getOriginal('role') === 'owner', 403));
    }
}
