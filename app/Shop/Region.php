<?php

namespace App\Shop;

use Carbon\CarbonImmutable;
use DateTimeInterface;
use Illuminate\Validation\ValidationException;

final class Region
{
    // Orders created before regional configuration was available were always ETB.
    public const LEGACY = [
        'currency' => 'ETB', 'precision' => 2, 'group_separator' => ',', 'decimal_separator' => '.',
        'time_zone' => 'Africa/Addis_Ababa', 'date_format' => 'd/m/Y', 'clock' => 24,
    ];

    /** An exact ASCII decimal suitable for reports and structured data. */
    public static function decimal(int|string $value, ?array $shop = null): string
    {
        $precision = ($shop ?? Branding::details())['precision'] ?? self::LEGACY['precision'];
        $digits = str_pad(ltrim((string) $value, '-'), $precision + 1, '0', STR_PAD_LEFT);
        $absolute = $precision ? substr($digits, 0, -$precision).'.'.substr($digits, -$precision) : $digits;

        return ($value < 0 ? '-' : '').$absolute;
    }

    public static function money(int|string $value, ?array $shop = null): string
    {
        $shop = ($shop ?? Branding::details()) + self::LEGACY;
        $parts = explode('.', self::decimal($value, $shop));
        $amount = preg_replace('/\B(?=(\d{3})+(?!\d))/', $shop['group_separator'], $parts[0]);
        if ((int) ($parts[1] ?? 0)) {
            $amount .= $shop['decimal_separator'].$parts[1];
        }

        return $amount.' '.$shop['currency'];
    }

    public static function phone(string $phone, ?array $shop = null): string
    {
        $shop ??= Branding::details();
        $digits = preg_replace('/\D/', '', $phone);
        if (str_starts_with(trim($phone), '+')) {
            $normalized = '+'.$digits;
        } elseif (str_starts_with($digits, '00')) {
            $normalized = '+'.substr($digits, 2);
        } else {
            $prefix = $shop['dial_code'];
            $national = in_array($prefix, ['+251', '+44', '+971']) ? preg_replace('/^0/', '', $digits) : $digits;
            $normalized = $prefix.$national;
        }
        if (! preg_match('/^\+[1-9]\d{6,14}$/', $normalized)) {
            throw ValidationException::withMessages(['phone' => 'Enter a phone number with its country code, up to 15 digits.']);
        }

        return $normalized;
    }

    public static function stamp(string|DateTimeInterface $date, ?array $shop = null): string
    {
        $shop = ($shop ?? Branding::details()) + self::LEGACY;

        return CarbonImmutable::parse($date, config('app.timezone'))->setTimezone($shop['time_zone'])
            ->format($shop['date_format'].($shop['clock'] == 12 ? ' g:i A T' : ' H:i T'));
    }

    public static function today(?int $branch = null): string
    {
        return now(Branding::details($branch)['time_zone'])->toDateString();
    }

    /** Add calendar days before converting to storage time, including 23/25-hour days. */
    public static function boundary(string $date, string $zone, bool $end = false): string
    {
        $midnight = CarbonImmutable::parse($date, $zone)->startOfDay();

        return ($end ? $midnight->addDay() : $midnight)->setTimezone(config('app.timezone'))->toDateTimeString();
    }
}
