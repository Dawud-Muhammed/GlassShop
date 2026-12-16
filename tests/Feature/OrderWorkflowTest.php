<?php

namespace Tests\Feature;

use App\Models\Frame;
use App\Models\Order;
use App\Models\User;
use App\Shop\OrderFiles;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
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
        $this->ok('late_payment', $fields + ['evidence' => $this->document()]);
        $this->ok('review_payment');
        $this->ok('verify_payment', $fields + ['matched' => 1]);
        $this->assertSame('expired', $this->order->status);
        $this->act('prepare')->assertSessionHasErrors('status');
        $this->ok('request_refund', ['amount' => $this->order->total, 'reason' => 'Late transfer'], true);
        $this->assertSame($this->frame->stock, $this->frame->fresh()->stock);
    }

    public function test_unauthorized_customer_details_do_not_leak_via_branch_search_or_order_payload(): void
    {
        $this->checkout(['fulfillment' => 'delivery', 'address' => 'Private address']);
        $optician = User::factory()->create(['role' => 'staff']);
        DB::table('branch_roles')->insert(['user_id' => $optician->id, 'branch_id' => $this->branch, 'role_id' => DB::table('roles')->where('template', 'Optician')->value('id')]);
        $this->actingAs($optician);
        $this->assertSame([], $this->get('/admin/orders?q=0900000000')->inertiaProps('orders'));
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
        $this->assertSame('expired',$this->order->fresh()->status);
    }
}
