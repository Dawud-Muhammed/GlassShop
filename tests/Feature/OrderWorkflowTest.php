<?php

namespace Tests\Feature;

use App\Models\Frame;
use App\Models\Order;
use App\Models\User;
use App\Notifications\VerifyAddress;
use App\Shop\OrderFiles;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class OrderWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $customer;

    private Order $order;

    private Frame $frame;

    private int $branch;

    private int $method;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->seed();
        Storage::fake('local');
        $this->frame = Frame::where('sku', 'LU-001')->firstOrFail();
        $this->owner = User::factory()->create(['role' => 'owner']);
        $this->customer = User::factory()->create();
        $this->branch = DB::table('branches')->min('id');
        $this->destination();
    }

    private function destination(): void
    {
        $this->actingAs($this->owner)->post('/admin/payments', [
            'branch_id' => $this->branch, 'provider' => 'Telebirr', 'account' => '091-234 5678', 'holder' => 'Optical',
            'instructions' => 'Synthetic payment destination',
        ])->assertSessionHasNoErrors()->assertRedirect();
        $this->method = DB::table('payment_methods')->max('id');
    }

    private function document(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('proof.pdf', "%PDF-1.4\n% synthetic private record\n%%EOF");
    }

    private function checkout(array $extra = []): void
    {
        $this->actingAs($this->customer)->put('/bag/'.$this->frame->id, ['quantity' => 2])->assertSessionHasNoErrors();
        $checkout = $this->get('/checkout')->assertOk();
        $this->post('/orders', $extra + [
            'token' => $checkout->inertiaProps('token'), 'name' => 'Sample', 'phone' => '0900000000',
            'branch_id' => $this->branch, 'fulfillment' => 'pickup',
        ])->assertSessionHasNoErrors()->assertRedirect('/orders');
        $this->order = Order::latest('id')->firstOrFail();
    }

    private function act(string $action, array $data = [], bool $customer = false): TestResponse
    {
        $o = $this->order->refresh();

        return $this->actingAs($customer ? $this->customer : $this->owner)
            ->post(($customer ? '' : '/admin')."/orders/$o->id/$action", $data + ['revision' => $o->revision, 'branch_id' => $this->branch]);
    }

    private function ok(string $action, array $data = [], bool $customer = false): void
    {
        $this->act($action, $data, $customer)->assertSessionHasNoErrors()->assertRedirect();
        $this->order->refresh();
    }

    private function transfer(): array
    {
        return ['method_id' => $this->method, 'amount' => $this->order->total, 'reference' => 'T01a-X', 'payment_date' => today()->toDateString()];
    }

    private function pay(): void
    {
        $this->ok('pay', $this->transfer() + ['evidence' => $this->document()], true);
        $this->assertSame('accepted', $this->order->status);
        $this->ok('review_payment');
    }

    private function verify(): void
    {
        $fields = $this->transfer() + ['matched' => 1, 'account' => '0912345678'];
        $this->act('verify_payment', ['amount' => 1] + $fields)->assertSessionHasErrors('amount');
        $this->ok('verify_payment', $fields);
        $this->act('verify_payment', $fields)->assertSessionHasErrors('status');
        $this->assertSame('confirmed', $this->order->fresh()->status);
    }

    private function complete(): void
    {
        $this->ok('prepare');
        $this->ok('mark_ready', ['checked' => 1]);
        $url = '/orders?q='.$this->order->number;
        $this->assertNull($this->get('/admin'.$url)->assertOk()->inertiaProps('orders.0.pickup_code'));
        $code = $this->actingAs($this->customer)->get($url)->assertOk()->inertiaProps('orders.0.pickup_code');
        $this->assertNotEmpty($code);
        $this->assertStringNotContainsString($code, DB::table('orders')->where('id', $this->order->id)->value('pickup_secret'));
        $fields = ['checked' => 1, 'code' => $code, 'collector' => 'Sample collector'];
        $this->act('complete', ['code' => 'wrong'] + $fields)->assertSessionHasErrors('code');
        $this->ok('complete', $fields);
        $this->act('complete', $fields)->assertSessionHasErrors('status');
        $this->assertSame('completed', $this->order->status);
        $this->assertNull($this->order->pickup_secret);
        $this->assertDatabaseCount('handovers', 1);
        $this->assertSame($this->frame->stock - 2, $this->frame->fresh()->stock);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'physical' => $this->frame->stock - 2, 'reserved' => 0]);
        $this->act('request_cancel', ['reason' => 'Already collected'], true)->assertSessionHasErrors('status');
    }

    public function test_quotes_rejection_resubmission_expiry_and_single_use_delivery_handover(): void
    {
        $this->checkout(['fulfillment' => 'delivery', 'address' => 'Sample street']);
        $this->travel(3)->days();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('requested', $this->order->fresh()->status);
        $this->assertDatabaseHas('stock_levels', ['physical' => $this->frame->stock, 'reserved' => 2, 'frame_id' => $this->frame->id]);
        $this->ok('quote', ['charges' => [['label' => 'Delivery', 'amount' => 1000]]]);
        $this->act('pay', [], true)->assertSessionHasErrors('status');
        $this->ok('correction', ['reason' => 'Fix fee'], true);
        $this->ok('quote', ['charges' => [['label' => 'Delivery', 'amount' => 800]]]);
        $this->ok('agree', [], true);
        $this->assertSame($this->frame->price * 2 + 800, $this->order->total);
        $this->assertDatabaseCount('order_quotes', 3);
        $this->pay();
        $payment = DB::table('payments')->first();
        $this->get('/orders/'.$this->order->id.'/receipts/'.$payment->id)->assertNotFound();
        $this->travel(3)->days();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('accepted', $this->order->fresh()->status);
        $this->ok('reject_payment', ['resolved' => 1, 'reason' => 'No matching transfer']);
        $this->pay();
        $this->verify();
        $this->assertSame(2, DB::table('payments')->count());
        $id = DB::table('payments')->max('id');
        $url = '/orders/'.$this->order->id;
        $this->get($url.'/receipts/'.$id)->assertOk()->assertSee('Payment receipt');
        $this->actingAs(User::factory()->create())->get($url.'/receipts/'.$id)->assertForbidden();
        $this->get($url.'/files/payments/'.$id)->assertForbidden();
        $this->complete();
        $this->assertDatabaseHas('handovers', ['collector_type' => 'representative']);
    }

    public function test_paid_cancellation_stops_handover_partial_and_final_refunds_require_verified_repayment(): void
    {
        $this->checkout();
        $this->ok('accept');
        $this->pay();
        $this->ok('request_cancel', ['reason' => 'Changed mind'], true);
        $this->act('approve_cancel', ['reason' => 'Too soon'])->assertSessionHasErrors('status');
        $this->verify();
        $this->act('prepare')->assertSessionHasErrors('status');
        $this->ok('approve_cancel', ['reason' => 'Accepted']);
        $this->assertSame($this->frame->stock, $this->frame->fresh()->stock);
        foreach ([100, $this->order->total - 100] as $i => $amount) {
            $this->ok('request_refund', ['reason' => 'Cancelled', 'amount' => $amount], true);
            $this->ok('approve_refund', ['reason' => 'Within terms']);
            $this->ok('send_refund', ['reference' => 'RF'.$i, 'evidence' => $this->document()]);
            $this->assertSame($i * 100, $this->order->refunded);
            $fields = ['matched' => 1, 'reference' => 'RF'.$i, 'amount' => $amount];
            $this->ok('verify_refund', $fields);
            $this->act('verify_refund', $fields)->assertSessionHasErrors('status');
            $this->assertSame($i ? 'Refunded' : 'Partially refunded', $this->get('/admin/orders')->inertiaProps('orders.0.payment_state'));
            $this->act('request_refund', ['reason' => 'Excess', 'amount' => $this->order->total], true)->assertSessionHasErrors();
        }
        $this->assertSame($this->order->total, $this->order->refunded);
    }

    public function test_pickup_return_inspection_preserves_unavailable_stock_and_prevents_repeated_returns(): void
    {
        $this->checkout();
        $this->ok('accept');
        $this->pay();
        $this->verify();
        $this->complete();
        $this->assertDatabaseHas('handovers', ['collector_type' => 'customer']);
        $fields = ['frame_id' => $this->frame->id, 'quantity' => 1, 'inspection' => 'Inspected'];
        $rev = $this->order->revision;
        $this->ok('receive_return', $fields + ['resellable' => 1]);
        $this->act('receive_return', $fields + ['resellable' => 1, 'revision' => $rev])->assertSessionHasErrors('status');
        $this->ok('receive_return', $fields + ['resellable' => 0]);
        $this->act('receive_return', $fields + ['resellable' => 1])->assertSessionHasErrors('quantity');
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'physical' => $this->frame->stock, 'unavailable' => 1]);
        $this->assertSame($this->frame->stock - 1, $this->frame->fresh()->stock);
    }

    public function test_optical_permissions_and_branch_restrictions_cover_actions_and_documents(): void
    {
        $this->checkout(['prescription' => $this->document()]);
        $this->act('accept')->assertSessionHasErrors('status');
        $this->ok('review_prescription', ['rx_status' => 'correction', 'notes' => 'Synthetic private instruction']);
        $this->ok('upload_prescription', ['prescription' => $this->document()], true);
        $this->ok('review_prescription', ['rx_status' => 'approved', 'notes' => 'Synthetic private instruction']);
        $this->ok('accept');
        $this->pay();
        $cashier = User::factory()->create(['role' => 'staff']);
        DB::table('branch_roles')->insert(['user_id' => $cashier->id, 'branch_id' => $this->branch, 'role_id' => DB::table('roles')->where('template', 'Cashier')->value('id')]);
        $this->actingAs($cashier)->get('/admin/orders?status=payments')->assertOk()->assertDontSee('Synthetic private instruction');
        $url = '/orders/'.$this->order->id;
        $this->get($url.'/prescription')->assertForbidden();
        $this->get($url.'/files/payments/'.DB::table('payments')->value('id'))->assertOk();
        $this->post('/admin'.$url.'/review_prescription', ['branch_id' => $this->branch])->assertForbidden();
        $branch = DB::table('branches')->insertGetId(['name' => 'Remote', 'code' => 'R']);
        DB::table('branch_roles')->where('user_id', $cashier->id)->update(['branch_id' => $branch]);
        $this->assertSame([], $this->get('/admin/orders')->inertiaProps('orders'));
        $this->get($url.'/files/payments/'.DB::table('payments')->value('id'))->assertForbidden();
        $this->post('/admin'.$url.'/verify_payment', ['branch_id' => $branch])->assertForbidden();
        $this->actingAs(User::factory()->create())->post($url.'/request_cancel')->assertForbidden();
    }

    public function test_verified_references_are_unique_across_branches_and_expiry_is_idempotent(): void
    {
        $this->checkout();
        $this->ok('accept');
        $this->pay();
        $this->verify();
        $this->branch = DB::table('branches')->insertGetId(['name' => 'Remote', 'code' => 'R']);
        DB::table('stock_levels')->insert(['branch_id' => $this->branch, 'frame_id' => $this->frame->id, 'physical' => 2]);
        $this->withSession(['active_branch' => $this->branch]);
        $this->destination();
        $this->checkout();
        $this->ok('accept');
        $this->act('pay', ['reference' => 't01a X', 'evidence' => $this->document()] + $this->transfer(), true)->assertSessionHasErrors('reference');
        $this->travel(3)->days();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('expired', $this->order->fresh()->status);
        $this->assertSame(1, DB::table('stock_movements')->where('type', 'release')->count());
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'branch_id' => $this->branch, 'reserved' => 0, 'physical' => 2]);
    }

    public function test_late_transfer_on_expired_order_can_only_be_refunded(): void
    {
        $this->checkout();
        $this->ok('accept');
        $this->travel(3)->days();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('expired', $this->order->refresh()->status);
        $this->act('pay', [], true)->assertSessionHasErrors('status');
        $this->act('late_payment', [], true)->assertForbidden();
        $fields = $this->transfer() + ['provider' => 'Telebirr', 'account' => '0912345678'];
        foreach ([100, $this->order->total - 100] as $i => $amount) {
            $part = ['amount' => $amount, 'reference' => 'LATE'.$i] + $fields;
            $this->ok('late_payment', $part + ['evidence' => $this->document()]);
            $this->ok('review_payment');
            $this->ok('verify_payment', $part + ['matched' => 1]);
        }
        $this->act('late_payment')->assertSessionHasErrors('status');
        $this->assertSame('expired', $this->order->status);
        $this->act('prepare')->assertSessionHasErrors('status');
        $this->ok('request_refund', ['amount' => $this->order->total, 'reason' => 'Late transfer'], true);
        $this->assertSame($this->frame->stock, $this->frame->fresh()->stock);
    }

    public function test_cancelled_order_reconciles_only_previously_offered_accounts_without_reserving_again(): void
    {
        $this->checkout();
        $this->ok('accept');
        $this->ok('request_cancel', ['reason' => 'Changed mind'], true);
        $this->ok('approve_cancel', ['reason' => 'Within terms']);
        $this->post('/admin/payments', ['branch_id' => $this->branch, 'id' => $this->method, 'active' => false])->assertSessionHasNoErrors();
        $this->post('/admin/payments', ['branch_id' => $this->branch, 'provider' => 'Telebirr', 'account' => '99999999', 'holder' => 'Shop', 'instructions' => 'New account'])->assertSessionHasNoErrors();
        $fields = $this->transfer() + ['provider' => 'Telebirr', 'account' => '0912345678'];
        $this->act('late_payment', ['account' => '99999999', 'evidence' => $this->document()] + $fields)->assertSessionHasErrors('account');
        $this->ok('late_payment', $fields + ['evidence' => $this->document()]);
        $this->act('late_payment')->assertSessionHasErrors('status');
        $this->ok('review_payment');
        $this->ok('verify_payment', $fields + ['matched' => 1]);
        $this->assertSame('cancelled', $this->order->status);
        $this->act('prepare')->assertSessionHasErrors('status');
        $this->ok('request_refund', ['amount' => $this->order->total, 'reason' => 'Late transfer'], true);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'branch_id' => $this->branch, 'reserved' => 0, 'physical' => $this->frame->stock]);
        $this->assertSame(1, DB::table('stock_movements')->where('type', 'release')->count());
    }

    public function test_order_write_rechecks_sessions_and_grants_after_waiting_for_access_edits(): void
    {
        $this->checkout();
        $staff = User::factory()->create(['role' => 'staff']);
        $role = DB::table('roles')->insertGetId(['name' => 'Order reviewer']);
        foreach (['orders.view', 'orders.accept'] as $permission) {
            DB::table('role_permissions')->insert(['role_id' => $role, 'permission' => $permission]);
        }
        DB::table('branch_roles')->insert(['user_id' => $staff->id, 'branch_id' => $this->branch, 'role_id' => $role]);
        $path = '/admin/orders/'.$this->order->id.'/accept';
        $args = ['branch_id' => $this->branch, 'revision' => $this->order->revision];
        // The request already passed authentication with the previous version.
        DB::table('users')->where('id', $staff->id)->increment('session_version');
        $this->actingAs($staff)->post($path, $args)->assertForbidden();
        $this->actingAs($staff->refresh())->withSession(['session_version' => $staff->session_version]);
        $locked = false;
        DB::listen(function ($query) use (&$locked, $role) {
            if (! $locked && str_contains($query->sql, 'pg_advisory_xact_lock_shared')) {
                // Simulate a revocation becoming visible just as the lock is acquired.
                $locked = true;
                DB::table('role_permissions')->where(['role_id' => $role, 'permission' => 'orders.accept'])->delete();
            }
        });
        $this->post($path, $args)->assertForbidden();
        $this->assertTrue($locked);
        $this->assertSame('requested', $this->order->fresh()->status);
    }

    public function test_stock_movement_reports_keep_variant_id_and_explicitly_label_current_sku(): void
    {
        $this->checkout();
        DB::table('frames')->where('id', $this->frame->id)->update(['sku' => 'RENAMED-1']);
        $this->actingAs($this->owner);
        $filter = '?type=movements&q=RENAMED-1';
        $row = $this->get('/admin/reports'.$filter)->assertOk()->inertiaProps('records.data.0');
        $this->assertSame($this->frame->id, $row['variant_id']);
        $this->assertSame('RENAMED-1', $row['current_sku']);
        $this->assertSame('LU-001', $this->order->items->first()->sku);
        $csv = $this->get('/admin/reports/export'.$filter)->assertOk()->streamedContent();
        $this->assertStringContainsString('variant_id,current_sku', $csv);
        $this->assertStringContainsString(','.$this->frame->id.',RENAMED-1,', $csv);
    }

    public function test_unauthorized_customer_details_do_not_leak_via_branch_search_or_order_payload(): void
    {
        $this->checkout(['fulfillment' => 'delivery', 'address' => 'Private address']);
        $optician = User::factory()->create(['role' => 'staff']);
        DB::table('branch_roles')->insert(['user_id' => $optician->id, 'branch_id' => $this->branch, 'role_id' => DB::table('roles')->where('template', 'Optician')->value('id')]);
        $this->actingAs($optician);
        $this->assertSame([], $this->get('/admin/orders?q=0900000000')->inertiaProps('orders'));
        $this->get('/admin/orders?customer='.$this->customer->id)->assertForbidden();
        $this->actingAs($this->owner)->get('/admin/orders?customer='.$this->customer->id)->assertOk();
        $this->assertSame([], $this->get('/admin/orders?customer='.$this->owner->id)->inertiaProps('orders'));
        $this->actingAs($optician);
        $order = $this->get('/admin/orders?q='.$this->order->number)->inertiaProps('orders.0');
        $this->assertArrayNotHasKey('phone', $order);
        $this->assertArrayNotHasKey('name', $order);
        $this->assertArrayNotHasKey('address', $order);
    }

    public function test_private_file_cleanup_only_occurs_on_rollback(): void
    {
        $files = new OrderFiles;
        try {
            DB::transaction(function () use ($files) {
                $files->put('payments', $this->document());
                throw new \RuntimeException('rolled back');
            });
            $this->fail('Transaction unexpectedly succeeded');
        } catch (\RuntimeException $e) {
            $this->assertSame('rolled back', $e->getMessage());
        }
        $this->assertSame([], Storage::disk('local')->allFiles());
        try {
            DB::transaction(function () use ($files) {
                $files->put('payments', $this->document());
                DB::afterCommit(fn () => throw new \RuntimeException('mail failed'));
            });
            $this->fail('Expected post-commit exception');
        } catch (\RuntimeException $e) {
            $this->assertSame('mail failed', $e->getMessage());
        }
        $this->assertCount(1, Storage::disk('local')->allFiles());
    }

    public function test_partial_payment_preserves_hold_until_the_entire_balance_is_matched(): void
    {
        $this->checkout();
        $this->ok('accept');
        $partial = ['amount' => 12500] + $this->transfer();
        $this->ok('pay', $partial + ['evidence' => $this->document()], true);
        $this->ok('review_payment');
        $this->ok('verify_payment', $partial + ['matched' => 1, 'account' => '0912345678']);
        $this->assertSame('accepted', $this->order->status);
        $this->assertSame(12500, $this->order->paid);
        $this->act('prepare')->assertSessionHasErrors('status');
        $this->travel(8)->days();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('accepted', $this->order->fresh()->status);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'reserved' => 2, 'physical' => $this->frame->stock]);
        $remaining = ['reference' => 'Second', 'amount' => $this->order->total - 12500] + $this->transfer();
        $this->ok('pay', $remaining + ['evidence' => $this->document()], true);
        $this->ok('review_payment');
        $this->ok('verify_payment', $remaining + ['matched' => 1, 'account' => '0912345678']);
        $this->assertSame('confirmed', $this->order->status);
        $this->assertSame($this->order->total, $this->order->paid);
    }

    public function test_quote_decline_releases_stock_and_retains_the_decision(): void
    {
        $this->checkout();
        $this->ok('quote', ['charges' => [['label' => 'Lenses', 'amount' => 1100]]]);
        $this->ok('decline', ['reason' => 'Outside my budget'], true);
        $this->assertSame('cancelled', $this->order->status);
        $this->assertDatabaseHas('order_quotes', ['status' => 'declined', 'reason' => 'Outside my budget']);
        $this->assertSame($this->frame->stock, $this->frame->fresh()->stock);
        $this->act('agree', [], true)->assertSessionHasErrors('status');
    }

    public function test_owner_only_methods_and_payment_window_are_scoped_to_one_branch(): void
    {
        $this->checkout();
        $this->get('/admin/payments')->assertForbidden();
        $this->post('/admin/payments', ['branch_id' => $this->branch, 'payment_hours' => 1])->assertForbidden();
        $this->assertSame([], $this->get('/orders')->inertiaProps('orders.0.methods'));
        $owner = $this->actingAs($this->owner);
        $owner->post('/admin/payments', ['branch_id' => $this->branch, 'payment_hours' => 2])->assertSessionHasNoErrors();
        $this->ok('accept');
        $this->assertTrue($this->order->expires_at->between(now()->addMinutes(119), now()->addMinutes(121)));
        $owner->post('/admin/payments', ['branch_id' => $this->branch, 'id' => $this->method, 'active' => false])->assertSessionHasNoErrors();
        $this->assertNull($this->order->fresh()->expires_at);
        $this->act('pay', $this->transfer() + ['evidence' => $this->document()], true)->assertSessionHasErrors('method_id');
        $this->assertSame([], $this->get('/orders')->inertiaProps('orders.0.methods'));
        $this->travel(3)->days();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('accepted', $this->order->fresh()->status);
        $this->destination();
        $this->assertSame($this->method, $this->actingAs($this->customer)->get('/orders')->inertiaProps('orders.0.methods.0.id'));
        $this->travel(3)->hours();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('expired', $this->order->fresh()->status);
    }

    public static function markets(): array
    {
        return [
            'Ethiopia' => ['ET', 'ETB', '+251', 'Africa/Addis_Ababa', '091 123 4567', '+251911234567', '15:15'],
            'United Kingdom' => ['GB', 'GBP', '+44', 'Europe/London', '07700 900123', '+447700900123', '13:15'],
            'United Arab Emirates' => ['AE', 'AED', '+971', 'Asia/Dubai', '050 123 4567', '+971501234567', '16:15'],
        ];
    }

    #[DataProvider('markets')]
    public function test_region_flows_through_checkout_print_email_and_reports(string $country, string $currency, string $dial_code, string $time_zone, string $phone, string $normalized, string $clock): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-07-15T12:15:00Z')->setTimezone(config('app.timezone')));
        $brand = 'Regional optical '.$country;
        $settings = compact('country', 'currency', 'dial_code', 'time_zone') + ['date_format' => 'Y-m-d', 'clock' => 24, 'precision' => 2];
        DB::table('shop_settings')->where('id', 1)->update(['name' => $brand, 'content' => json_encode($settings)]);
        $this->checkout(compact('phone'));
        $this->assertSame($normalized, $this->order->phone);
        $this->assertSame($currency, $this->order->terms['currency']);
        $this->assertSame(650000, $this->order->total);
        $this->ok('accept');
        $this->pay();
        $this->verify();
        $base = '/orders/'.$this->order->id;
        $this->actingAs($this->customer);
        foreach (['/invoice', '/receipts/'.DB::table('payments')->sole()->id] as $path) {
            $this->get($base.$path)->assertOk()->assertSee($brand)->assertSee('6,500 '.$currency)
                ->assertSee('2026-07-15 '.$clock)->assertSee($normalized)->assertSee('@media print', false)
                ->assertHeader('X-Robots-Tag', 'noindex, noarchive');
        }
        $notice = (new VerifyAddress('12345678'))->toMail($this->customer);
        $this->assertSame($brand.' · Verify your email', $notice->subject);
        $this->assertStringContainsString($brand, (string) $notice->render());
        $filters = '?type=payments&from=2026-07-15&to=2026-07-15';
        $this->actingAs($this->owner);
        $this->assertEquals(650000, $this->get('/admin/reports'.$filters)->assertOk()->inertiaProps('totals.amount'));
        $csv = $this->get('/admin/reports/export'.$filters)->assertOk()->streamedContent();
        $this->assertStringContainsString('6500.00,Telebirr,'.$currency.',2,'.$time_zone, $csv);
    }

    public function test_original_shop_terms_fees_tax_and_destinations_survive_changes_and_reprinting(): void
    {
        $terms = [
            'currency' => 'GBP', 'precision' => 2, 'dial_code' => '+44', 'time_zone' => 'Europe/London',
            'invoice_prefix' => 'ORIGINAL', 'receipt_footer' => 'Thank you for visiting our practice',
            'tax_label' => 'Sales tax', 'tax_bps' => 500, 'tax_inclusive' => false, 'delivery_fee' => 1000,
            'lens_options' => [['id' => 'frame-only', 'label' => 'Frame only', 'amount' => 0],
                ['id' => 'lens', 'label' => 'Custom lens', 'amount' => 3000]],
        ];
        DB::table('shop_settings')->where('id', 1)->update(['name' => 'Initial Shop', 'content' => json_encode($terms)]);
        $this->checkout(['lens' => 'lens', 'fulfillment' => 'delivery', 'address' => 'Example Road']);
        $this->assertSame(686700, $this->order->total);
        $this->assertSame('Custom lens', $this->order->terms['lens']['label']);
        $this->assertSame('+44900000000', $this->order->phone);
        $this->assertSame($this->frame->lens_width, $this->order->items->sole()->variant['lens_width']);
        $this->ok('quote', ['charges' => [['label' => 'Adjustment', 'amount' => -1000]]]);
        $this->ok('agree', [], true);
        $this->assertSame(685650, $this->order->total);
        $this->assertContains($this->method, $this->order->terms['offered_methods']);
        $this->pay();
        $this->verify();
        $payment = DB::table('payments')->first();
        $base = '/orders/'.$this->order->id;
        $receipt = $base.'/receipts/'.$payment->id;
        $this->actingAs($this->customer);
        $before = $this->get($receipt)->assertOk()->assertSee('Initial Shop')->assertSee('6,856.50 GBP')
            ->assertSee('ORIGINAL-')->assertSee('Sales tax')->assertSee('091-234 5678')->getContent();
        DB::table('shop_settings')->where('id', 1)->update(['name' => 'Renamed Shop', 'content' => '{}']);
        DB::table('branches')->where('id', $this->branch)->update(['name' => 'Renamed Branch']);
        DB::table('payment_methods')->where('id', $this->method)->update(['active' => false]);
        $this->ok('document_note', ['reason' => 'Original transfer date confirmed by receiving branch.']);
        $this->actingAs($this->customer)->get($receipt)->assertOk()->assertContent($before);
        $this->get('/orders')->assertSee('Original transfer date confirmed by receiving branch.');
        $this->get($base.'/invoice')->assertOk()->assertSee('Initial Shop')->assertDontSee('Renamed Branch')
            ->assertSee('6,856.50 GBP')->assertSee('Custom lens')->assertSee('Thank you for visiting our practice');
        $this->actingAs(User::factory()->create())->get($base.'/invoice')->assertForbidden();
    }

    public function test_interrupted_upload_and_excess_transfer_pause_expiry_until_reconciliation(): void
    {
        $this->checkout();
        $this->ok('accept');
        $this->ok('report_transfer', [], true);
        $this->travel(4)->days();
        $this->artisan('orders:expire')->assertSuccessful();
        $this->assertSame('accepted', $this->order->fresh()->status);
        $this->assertSame('Transfer inquiry', $this->actingAs($this->owner)->get('/admin/orders?status=payments')->assertOk()->inertiaProps('orders.0.payment_state'));
        $this->act('resolve_transfer', ['reason' => 'Still unresolved'])->assertSessionHasErrors('resolved');
        $fields = ['amount' => $this->order->total + 100] + $this->transfer();
        $this->ok('pay', $fields + ['evidence' => $this->document()], true);
        $this->ok('review_payment');
        $this->act('verify_payment', $fields + ['matched' => 1, 'account' => '0912345678'])->assertSessionHasErrors('amount');
        $this->assertSame(0, $this->order->fresh()->paid);
        $this->act('reject_payment', ['reason' => 'Check excess'])->assertSessionHasErrors('resolved');
        $this->ok('reject_payment', ['reason' => 'Transfer reversed', 'resolved' => true]);
        $this->ok('report_transfer', [], true);
        $this->ok('resolve_transfer', ['reason' => 'No incoming transfer', 'resolved' => true]);
        $this->assertNotNull($this->order->expires_at);
        $this->assertSame([], $this->get('/admin/orders?status=payments')->inertiaProps('orders'));
    }

    public function test_checkout_rejects_stale_policies_before_stock_reservation(): void
    {
        $this->actingAs($this->customer)->put('/bag/'.$this->frame->id, ['quantity' => 1]);
        $token = $this->get('/checkout')->inertiaProps('token');
        DB::table('shop_settings')->where('id', 1)->update(['content' => json_encode(['policies' => 'Updated terms'])]);
        $this->post('/orders', [
            'token' => $token, 'name' => 'Customer', 'phone' => '0900000000',
            'branch_id' => $this->branch, 'fulfillment' => 'pickup',
        ])->assertSessionHasErrors('branch_id');
        $this->assertDatabaseCount('orders', 0);
        $this->assertNotSame($token, $this->get('/checkout')->inertiaProps('token'));
    }

    public function test_preferred_branch_supplies_checkout_terms_and_stale_destinations_stay_retired(): void
    {
        $other = DB::table('branches')->insertGetId(['name' => 'Gulf', 'code' => 'G']);
        DB::table('stock_levels')->insert(['frame_id' => $this->frame->id, 'branch_id' => $other, 'physical' => 2]);
        DB::table('shop_settings')->where('id', 1)->update(['content' => json_encode([
            'dial_code' => '+971', 'currency' => 'AED', 'last_currency_method_id' => $this->method,
            'overrides' => [$other => ['time_zone' => 'Asia/Dubai', 'pickup' => 'Visit the Gulf branch.', 'delivery_enabled' => false]],
        ])]);
        DB::table('payment_methods')->where('id', $this->method)->update(['active' => false]);
        $this->actingAs($this->owner)->post('/admin/payments', ['branch_id' => $this->branch, 'id' => $this->method, 'active' => true])->assertSessionHasErrors('id');
        $this->post('/admin/payments', ['branch_id' => $this->branch, 'currency' => 'ETB'])->assertSessionHasErrors('currency');
        $this->assertFalse(DB::table('payment_methods')->where('id', $this->method)->value('active'));
        $this->actingAs($this->customer)->put('/bag-branch', ['branch_id' => $other])->assertSessionHasNoErrors();
        $this->put('/bag/'.$this->frame->id, ['quantity' => 2])->assertSessionHasNoErrors();
        $review = $this->get('/checkout')->assertOk();
        $this->assertSame($other, $review->inertiaProps('preferredBranch'));
        $selected = collect($review->inertiaProps('branches'))->firstWhere('id', $other);
        $this->assertSame('Asia/Dubai', $selected['terms']['time_zone']);
        $this->assertNull($selected['options'][0]['delivery']);
        $fields = ['token' => $review->inertiaProps('token'), 'branch_id' => $other, 'name' => 'Customer', 'phone' => '050 123 4567'];
        $this->post('/orders', $fields + ['fulfillment' => 'delivery'])->assertSessionHasErrors('branch_id');
        $this->post('/orders', $fields + ['fulfillment' => 'pickup'])->assertSessionHasNoErrors();
        $this->assertSame('Visit the Gulf branch.', Order::sole()->terms['pickup']);
        $this->assertSame('+971501234567', Order::sole()->phone);
        $this->assertSame('AED', Order::sole()->terms['currency']);
    }

    public function test_private_documents_and_queues_deny_suspended_single_branch_staff_and_isolate_roles(): void
    {
        $this->checkout(['prescription' => $this->document()]);
        $this->ok('review_prescription', ['rx_status' => 'correction', 'notes' => 'Private optical note']);
        $original = DB::table('prescription_reviews')->first();
        $this->ok('upload_prescription', ['prescription' => $this->document()], true);
        $this->ok('review_prescription', ['rx_status' => 'approved', 'notes' => 'Private optical note']);
        $this->ok('accept');
        $this->pay();
        $this->verify();
        $url = '/orders/'.$this->order->id;
        $payment = DB::table('payments')->first();
        $rx = $url.'/files/prescriptions/'.$original->id;
        $proof = $url.'/files/payments/'.$payment->id;
        $receipt = $url.'/receipts/'.$payment->id;
        $this->actingAs($this->customer)->get($rx)->assertOk();
        $this->actingAs(User::factory()->create())->get($rx)->assertForbidden();
        $staff = User::factory()->create(['role' => 'staff']);
        $role = fn ($name) => DB::table('roles')->where('template', $name)->value('id');
        DB::table('branch_roles')->insert(['user_id' => $staff->id, 'branch_id' => $this->branch, 'role_id' => $role('Optician')]);
        $this->actingAs($staff)->get($rx)->assertOk();
        $this->get($proof)->assertForbidden();
        $this->get($receipt)->assertForbidden();
        $this->get($url.'/invoice')->assertForbidden();
        $this->get('/admin/orders')->assertOk()->assertDontSee('091-234 5678')->assertDontSee($payment->reference)
            ->assertDontSee($payment->evidence_path)->assertDontSee('offered_methods');
        DB::table('branch_roles')->where('user_id', $staff->id)->update(['role_id' => $role('Cashier')]);
        $this->get($rx)->assertForbidden();
        $this->get($proof)->assertOk();
        $this->get($receipt)->assertOk()->assertDontSee('Private optical note')->assertDontSee($original->document_path);
        $page = $this->get('/admin/orders')->assertOk()->assertDontSee('Private optical note')
            ->assertDontSee('encrypted_notes')->assertDontSee('document_path')->assertDontSee('evidence_path');
        $this->assertSame([], $page->inertiaProps('orders.0.reviews'));
        $this->assertArrayNotHasKey('has_prescription', $page->inertiaProps('orders.0'));
        $this->assertFalse($page->inertiaProps('workspace.switchable'));
        $this->actingAs($this->owner)->post('/admin/access/team/'.$staff->id.'/suspend', ['branch_id' => $this->branch])->assertSessionHasNoErrors();
        foreach ([$receipt, $proof, '/admin/orders', '/admin/reports/export?type=payments'] as $path) {
            $this->actingAs($staff->fresh())->get($path)->assertRedirect('/staff/login');
        }
        $this->actingAs($this->owner);
        foreach (['activity', 'payments', 'orders'] as $type) {
            $csv = $this->get('/admin/reports/export?type='.$type)->assertOk()->streamedContent();
            foreach (['Private optical note', $payment->evidence_path, $original->document_path, '091-234 5678', $payment->reference] as $private) {
                $this->assertStringNotContainsString($private, $csv);
            }
        }
    }
}
