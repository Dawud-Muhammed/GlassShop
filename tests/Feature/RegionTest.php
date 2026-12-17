<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use App\Shop\OrderPricing;
use App\Shop\Region;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class RegionTest extends TestCase
{
    use RefreshDatabase;

    public function test_exact_decimals_rounding_and_regional_contacts(): void
    {
        $this->assertSame('4,500 ETB', Region::money(450000, Region::LEGACY));
        $this->assertSame('1,234 JPY', Region::money(1234, ['currency' => 'JPY', 'precision' => 0]));
        $this->assertSame('-1.234,005 KWD', Region::money(-1234005, [
            'precision' => 3, 'currency' => 'KWD', 'decimal_separator' => ',', 'group_separator' => '.',
        ]));
        $this->assertSame('123456789123456789.012', Region::decimal('123456789123456789012', ['precision' => 3]));
        $this->assertSame('+251911234567', Region::phone('091 123 4567', ['dial_code' => '+251']));
        $this->assertSame('+447700900123', Region::phone('07700 900123', ['dial_code' => '+44']));
        $this->assertSame('+971501234567', Region::phone('050 123 4567', ['dial_code' => '+971']));
        $this->assertSame('+447700900123', Region::phone('0044 7700 900123', ['dial_code' => '+971']));
        $tax = ['tax_label' => 'Local levy', 'tax_inclusive' => false, 'tax_bps' => 500, 'rounding' => 'half_up'];
        $this->assertSame(11, OrderPricing::quote(10, $tax, null, false)['total']);
        $this->assertSame(10, OrderPricing::quote(10, ['rounding' => 'half_even'] + $tax, null, false)['total']);
        $this->assertSame(32, OrderPricing::quote(30, ['rounding' => 'half_even'] + $tax, null, false)['total']);
        $this->assertSame(31, OrderPricing::quote(30, ['rounding' => 'down'] + $tax, null, false)['total']);
        $included = OrderPricing::quote(105, ['tax_inclusive' => true] + $tax, null, false);
        $this->assertSame(105, $included['total']);
        $this->assertSame(5, $included['charges'][0]['amount']);
        $this->assertTrue($included['charges'][0]['included']);
    }

    public function test_branch_business_dates_across_daylight_saving_and_distinct_historical_currency_totals(): void
    {
        $this->withoutVite();
        $this->seed();
        $branch = DB::table('branches')->min('id');
        DB::table('shop_settings')->where('id', 1)->update([
            'content' => json_encode(['overrides' => [$branch => ['time_zone' => 'Europe/London']]]),
        ]);
        $customer = User::factory()->create();
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $clock = fn ($iso) => CarbonImmutable::parse($iso)->setTimezone(config('app.timezone'))->toDateTimeString();
        $this->assertSame($clock('2026-03-29T23:00:00Z'), Region::boundary('2026-03-29', 'Europe/London', true));
        $this->assertSame($clock('2026-10-24T23:00:00Z'), Region::boundary('2026-10-25', 'Europe/London'));
        foreach ([
            ['LON001', '2026-10-24T22:59:59Z', 999, 'GBP', 2],
            ['LON002', '2026-10-24T23:00:00Z', 321, 'GBP', 2],
            ['LON003', '2026-10-25T23:59:59Z', 901, 'KWD', 3],
            ['LON004', '2026-10-26T00:00:00Z', 777, 'KWD', 3],
        ] as [$number, $time, $total, $currency, $precision]) {
            Order::forceCreate([
                'number' => $number, 'user_id' => $customer->id, 'branch_id' => $branch,
                'name' => 'Synthetic', 'phone' => '07700900123', 'checkout_token' => Str::uuid(),
                'total' => $total, 'paid' => $total, 'status' => 'completed', 'completed_at' => $clock($time),
                'terms' => compact('currency', 'precision'),
            ]);
        }
        $query = '?type=sales&from=2026-10-25&to=2026-10-25';
        $page = $this->get('/admin/reports'.$query)->assertOk();
        $this->assertSame(2, $page->inertiaProps('records.total'));
        $this->assertSame([], $page->inertiaProps('totals'));
        $this->assertEquals(['GBP' => 321, 'KWD' => 901], collect($page->inertiaProps('summaries'))->pluck('total', 'currency')->all());
        $csv = $this->get('/admin/reports/export'.$query)->assertOk()->streamedContent();
        $this->assertStringContainsString('3.21,GBP,2,Europe/London', $csv);
        $this->assertStringContainsString('0.901,KWD,3,Europe/London', $csv);
        $this->assertStringNotContainsString('LON004', $csv);
        $this->assertEquals(321, $this->get('/admin/reports'.$query.'&currency=GBP')->inertiaProps('totals.total'));
        $this->travelTo(CarbonImmutable::parse('2026-10-26T05:00:00Z'));
        $this->assertSame(1, $this->get('/admin/reports?type=sales&week=1')->assertOk()->inertiaProps('records.total'));
        DB::table('shop_settings')->where('id', 1)->update(['content->week_start' => 0]);
        $this->assertSame(3, $this->get('/admin/reports?type=sales&week=1')->assertOk()->inertiaProps('records.total'));
        $this->get('/admin')->assertOk();
    }
}
