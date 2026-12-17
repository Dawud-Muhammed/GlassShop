<?php

namespace App\Shop;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;

final class Favorites
{
    public function __construct(private readonly Request $request) {}

    private function path(User $user): string
    {
        return 'favorites/'.$user->getKey().'.enc';
    }

    public function ids(): array
    {
        $user = $this->request->user();
        if (! $user) {
            return $this->request->session()->get('saved', []);
        }
        $path = $this->path($user);
        $disk = Storage::disk('local');
        if (! $disk->exists($path)) {
            return [];
        }

        return json_decode(Crypt::decryptString($disk->get($path)), true, flags: JSON_THROW_ON_ERROR);
    }

    // Carry guest selections across authentication exactly once. A sign-out clears the guest session.
    public function merge(): void
    {
        $guest = $this->request->session()->get('saved', []);
        if ($guest) {
            $this->change($guest, true);
            $this->request->session()->forget('saved');
        }
    }

    public function change(array $ids, bool $save): void
    {
        $user = $this->request->user();
        DB::transaction(function () use ($user, $ids, $save) {
            if ($user) {
                User::lockForUpdate()->findOrFail($user->id);
            }
            $existing = $this->ids();
            $next = array_values($save ? array_unique([...$ids, ...$existing]) : array_diff($existing, $ids));
            if (! $user) {
                $this->request->session()->put('saved', $next);

                return;
            }
            // The private disk is local. Atomic rename keeps concurrent readers off partially written data.
            $disk = Storage::disk('local');
            $path = $this->path($user);
            $temporary = $path.'.'.bin2hex(random_bytes(8));
            try {
                if ($disk->put($temporary, Crypt::encryptString(json_encode($next, JSON_THROW_ON_ERROR))) && $disk->move($temporary, $path)) {
                    return;
                }
            } catch (Throwable) {
                // Keep the existing file, and avoid logging a private storage path.
            }
            $disk->delete($temporary);
            throw ValidationException::withMessages(['saved' => 'Could not update saved items. Please retry.']);
        });
    }
}
