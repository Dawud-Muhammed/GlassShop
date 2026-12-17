<?php

namespace App\Shop;

use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OrderFiles
{
    public const RULES = ['file', 'mimes:jpg,jpeg,png,pdf', 'extensions:jpg,jpeg,png,pdf', 'max:5120'];

    public function put(string $type, UploadedFile $file): string
    {
        $bytes = $file->get();
        $field = match ($type) {
            'prescriptions' => 'prescription', 'payment-qr' => 'qr', default => 'evidence',
        };
        $valid = $file->extension() === 'pdf'
            ? str_starts_with($bytes, '%PDF-') && preg_match('/%%EOF\s*$/D', $bytes)
                && ! preg_match('~/(JavaScript|JS|Launch|EmbeddedFile)\b~i', $bytes)
            : ($size = @getimagesizefromstring($bytes)) && in_array($size[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG])
                && $size[0] * $size[1] <= 50000000;
        if (! $valid) {
            throw ValidationException::withMessages([$field => 'This file is incomplete or unsupported. Try a clear JPEG, PNG or a standard PDF.']);
        }
        // A keyed directory detects matching evidence without exposing source files or their hashes.
        $fingerprint = $type === 'payments' ? hash_hmac('sha256', $bytes, config('app.key')).'/' : '';
        $path = $type.'/'.$fingerprint.Str::uuid().'.'.$file->extension();
        if (! Storage::disk('local')->put($path, Crypt::encryptString($bytes))) {
            throw ValidationException::withMessages([$field => 'The file could not be saved. Please try again.']);
        }
        // Delete only on database rollback. A post-commit mail failure must
        // never remove a prescription or receipt referenced by committed rows.
        DB::afterRollBack(fn () => Storage::disk('local')->delete($path));

        return $path;
    }

    public static function download(?string $path, string $filename): Response
    {
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        return response(Crypt::decryptString(Storage::disk('local')->get($path)), 200, [
            'Content-Type' => 'application/octet-stream',
            'Content-Disposition' => 'attachment; filename="'.$filename.'.'.pathinfo($path, PATHINFO_EXTENSION).'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
