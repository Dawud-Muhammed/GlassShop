<?php

namespace Tests\Feature;

use App\Models\Frame;
use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class ShopTest extends TestCase
{
    use RefreshDatabase;

    private Frame $frame;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->seed();
        User::factory()->create(['role' => 'owner']);
        $this->frame = Frame::where('sku', 'LU-001')->firstOrFail();
    }

    private function startOrder(int $quantity = 1): array
    {
        $this->actingAs(User::factory()->create()->refresh());
        $this->put('/bag/'.$this->frame->id, ['quantity' => $quantity])->assertSessionHasNoErrors();

        return [
            'name' => 'Demo Customer', 'branch_id' => DB::table('branches')->min('id'), 'fulfillment' => 'pickup',
            'phone' => '+251 91 000 0000',
            'token' => $this->get('/checkout')->assertOk()->inertiaProps('token'),
        ];
    }

    public function test_catalog_excludes_archived_frames_and_includes_out_of_stock_frames(): void
    {
        $this->frame->update(['active' => false]);
        $other = Frame::where('sku', 'LU-002')->firstOrFail();
        $other->update(['stock' => 0]);
        $this->seed(); // Re-running demo setup must respect stock and visibility edits.
        $frames = $this->get('/')->assertOk()->inertiaProps('frames');
        $this->assertCount(11, $frames);
        $this->assertSame(0, collect($frames)->firstWhere('id', $other->id)['stock']);
        $this->get('/frames/'.$this->frame->id)->assertNotFound();
        $this->put('/bag/'.$this->frame->id, ['quantity' => 1])->assertNotFound();
        $this->put('/bag/'.$other->id, ['quantity' => 1])->assertSessionHasErrors('quantity');
    }

    public function test_guest_bag_enforces_absolute_quantities_and_protects_checkout(): void
    {
        $path = '/bag/'.$this->frame->id;
        $this->put($path, ['quantity' => 3])->assertSessionHasNoErrors();
        $this->put($path, ['quantity' => 2])->assertSessionHas('bag', [$this->frame->id => 2]);
        $this->put($path, ['quantity' => 11])->assertSessionHasErrors('quantity');
        $this->put($path, ['quantity' => -1])->assertSessionHasErrors('quantity');
        $this->assertSame(2, $this->get('/bag')->inertiaProps('items.0.quantity'));
        $this->get('/checkout')->assertRedirect('/login');
        $this->post('/orders')->assertRedirect('/login');

        $this->frame->update(['active' => false]);
        $this->put($path, ['quantity' => 0])->assertSessionHas('bag', []);
    }

    public function test_checkout_recomputes_totals_snapshots_items_and_accepts_a_retry_only_once(): void
    {
        $checkout = $this->startOrder(2);
        $this->assertSame($checkout['token'], $this->get('/checkout')->inertiaProps('token'));
        $this->post('/orders', [...$checkout, 'total' => 1, 'status' => 'collected', 'price' => 0])
            ->assertRedirect('/orders')->assertSessionMissing('bag');
        $this->post('/orders', $checkout)->assertRedirect('/orders');

        $order = Order::sole();
        $this->assertSame('requested', $order->status);
        $this->assertSame($this->frame->price * 2, $order->total);
        $this->assertSame($this->frame->stock - 2, $this->frame->fresh()->stock);
        $this->frame->update(['price' => 1, 'name' => 'Renamed frame']);
        $this->assertSame('Tana', $order->items->sole()->name);
        $this->assertSame($order->total, 2 * $order->items->sole()->price);
        $this->assertArrayNotHasKey('checkout_token', $this->get('/orders')->inertiaProps('orders.0'));
    }

    public function test_changed_prices_invalid_tokens_and_archived_items_block_checkout(): void
    {
        $checkout = $this->startOrder();
        $this->post('/orders', [...$checkout, 'token' => (string) Str::uuid()])->assertSessionHasErrors('bag');
        $this->frame->increment('price', 10000);
        $this->post('/orders', $checkout)->assertRedirect('/bag')->assertSessionHasErrors('bag');

        $checkout['token'] = $this->get('/checkout')->inertiaProps('token');
        $this->frame->update(['active' => false]);
        $this->post('/orders', $checkout)->assertRedirect('/bag')->assertSessionHasErrors('bag');
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_out_of_stock_second_item_keeps_first_item_available(): void
    {
        $other = Frame::where('sku', 'LU-002')->firstOrFail();
        $this->put('/bag/'.$other->id, ['quantity' => 2]);
        $checkout = $this->startOrder(3);
        $other->update(['stock' => 1]);
        $this->post('/orders', $checkout)->assertRedirect('/bag')->assertSessionHasErrors('bag');
        $this->assertSame($this->frame->stock, $this->frame->fresh()->stock);
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_stale_second_cancellation_cannot_return_the_same_stock_twice(): void
    {
        $checkout = $this->startOrder(3);
        $this->post('/orders', $checkout)->assertRedirect('/orders');
        $order = Order::sole();
        $this->post("/orders/$order->id/request_cancel", ['revision' => $order->revision, 'reason' => 'Changed mind'])->assertSessionHasNoErrors();
        $payload = ['branch_id' => $order->branch_id, 'revision' => $order->fresh()->revision, 'reason' => 'Approved'];
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $this->post("/admin/orders/$order->id/approve_cancel", $payload)->assertSessionHasNoErrors();
        $this->post("/admin/orders/$order->id/approve_cancel", $payload)->assertSessionHasErrors('status');
        $this->assertSame($this->frame->stock, $this->frame->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')->where('type', 'release')->count());
    }

    public function test_prescriptions_are_encrypted_and_visible_only_to_the_customer_and_owner(): void
    {
        Storage::fake('local');
        $document = "%PDF-1.4\n% synthetic prescription\n%%EOF";
        $checkout = $this->startOrder();
        $file = UploadedFile::fake()->createWithContent('example.pdf', $document);
        $this->post('/orders', [
            ...$checkout,
            'prescription' => new UploadedFile($file->getPathname(), 'example.pdf', 'application/pdf', null, true),
        ])->assertRedirect('/orders');

        $order = Order::sole();
        $this->assertStringNotContainsString($document, Storage::disk('local')->get($order->prescription_path));
        $row = $this->get('/orders')->inertiaProps('orders.0');
        $this->assertTrue($row['has_prescription']);
        $this->assertArrayNotHasKey('prescription_path', $row);
        $url = '/orders/'.$order->id.'/prescription';
        $this->get($url)->assertOk()->assertContent($document);
        $this->actingAs(User::factory()->create()->refresh());
        $this->assertSame([], $this->get('/orders')->inertiaProps('orders'));
        $this->get($url)->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'staff']))->get($url)->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'owner']))->get($url)->assertContent($document);
    }

    public function test_invalid_attachments_never_reach_private_storage_or_create_an_order(): void
    {
        Storage::fake('local');
        $checkout = $this->startOrder();
        $spoofed = UploadedFile::fake()->createWithContent('spoofed.pdf', '<p>Not a PDF</p>');
        foreach ([
            new UploadedFile($spoofed->getPathname(), 'spoofed.pdf', 'application/pdf', null, true),
            UploadedFile::fake()->create('large.pdf', 5121, 'application/pdf'),
        ] as $file) {
            $this->post('/orders', [...$checkout, 'prescription' => $file])->assertSessionHasErrors('prescription');
        }

        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertDatabaseCount('orders', 0);
        $this->assertSame($this->frame->stock, $this->frame->fresh()->stock);
    }
}
