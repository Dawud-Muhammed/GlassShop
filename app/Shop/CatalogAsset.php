<?php

namespace App\Shop;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

final class CatalogAsset
{
    /** @return array{string,string,string} kind, content type and bytes */
    public static function prepare(UploadedFile $file): array
    {
        $mime = $file->getMimeType();
        $extension = strtolower($file->getClientOriginalExtension());
        $bytes = $file->get();
        if (in_array($mime, ['image/png', 'image/jpeg', 'image/webp'], true)) {
            $size = @getimagesizefromstring($bytes);
            if (! $size || $size[0] * $size[1] > 24000000 || max($size[0], $size[1]) > 10000) {
                self::reject('Use a photo up to 24 megapixels.');
            }
            $img = @imagecreatefromstring($bytes);
            if (! $img) {
                self::reject('This photo could not be decoded.');
            }
            $ratio = min(1, 1920 / max($size[0], $size[1]));
            $w = max(1, (int) round($size[0] * $ratio));
            $h = max(1, (int) round($size[1] * $ratio));
            $scaled = imagecreatetruecolor($w, $h);
            imagealphablending($scaled, false);
            imagesavealpha($scaled, true);
            imagecopyresampled($scaled, $img, 0, 0, 0, 0, $w, $h, $size[0], $size[1]);
            ob_start();
            imagewebp($scaled, null, 86);
            $encoded = ob_get_clean();
            if (! $encoded) {
                self::reject('Could not optimize this photo.');
            }

            return ['photo', 'image/webp', $encoded];
        }
        if (in_array($mime, ['video/mp4', 'video/webm'], true)) {
            return ['video', $mime, $bytes];
        }
        if (! in_array($extension, ['glb', 'gltf'], true)) {
            self::reject('Use PNG, JPEG, WebP, MP4, WebM, GLB or embedded glTF.');
        }
        $json = $bytes;
        if ($extension === 'glb') {
            if (strlen($bytes) < 20 || substr($bytes, 0, 8) !== "glTF\x02\x00\x00\x00" || substr($bytes, 16, 4) !== 'JSON' || unpack('V', $bytes, 8)[1] !== strlen($bytes)) {
                self::reject('Invalid GLB container.');
            }
            $json = substr($bytes, 20, unpack('V', $bytes, 12)[1]);
        }
        $model = json_decode($json, true, 64);
        if (($model['asset']['version'] ?? '') !== '2.0' || empty($model['meshes'])) {
            self::reject('Supply a glTF 2.0 model with a frame mesh.');
        }
        array_walk_recursive($model, function ($value, $key) {
            if ($key === 'uri' && (! is_string($value) || ! preg_match('~^data:(application/(octet-stream|gltf-buffer)|image/(jpeg|png|webp));base64,~i', $value))) {
                self::reject('Export one self-contained model with embedded buffers and textures.');
            }
        });

        return ['model', $extension === 'glb' ? 'model/gltf-binary' : 'model/gltf+json', $bytes];
    }

    /** Generate only allowlisted derivatives of an already authorized WebP. */
    public static function responsive(string $path, int $width): string
    {
        $target = $path.'.'.$width.'.webp';
        if (is_file($target)) {
            return $target;
        }
        $size = @getimagesize($path);
        if (! $size || $size[0] <= $width || $size[2] !== IMAGETYPE_WEBP) {
            return $path;
        }
        $image = @imagecreatefromwebp($path);
        if (! $image) {
            return $path;
        }
        $height = max(1, (int) round($size[1] * $width / $size[0]));
        $scaled = imagecreatetruecolor($width, $height);
        imagealphablending($scaled, false);
        imagesavealpha($scaled, true);
        imagecopyresampled($scaled, $image, 0, 0, 0, 0, $width, $height, $size[0], $size[1]);
        $tmp = $target.'.'.bin2hex(random_bytes(8));
        if (@imagewebp($scaled, $tmp, 85) && is_file($tmp) && filesize($tmp) > 0 && @rename($tmp, $target)) {
            return $target;
        }
        @unlink($tmp);

        return $path;
    }

    private static function reject(string $message): never
    {
        throw ValidationException::withMessages(['media' => $message]);
    }
}
