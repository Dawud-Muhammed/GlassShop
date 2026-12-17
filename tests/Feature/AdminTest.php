<?php

namespace Tests\Feature;

use App\Jobs\SendUpdate;
use App\Models\Frame;
use App\Models\Order;
use App\Models\User;
use App\Shop\Activity;
use App\Shop\Branding;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\TestCase;

class AdminTest extends TestCase
{
    use RefreshDatabase;

    protected User $owner;

    protected Frame $frame;

    protected int $branch;

    protected int $second;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->seed();
        $this->frame = Frame::where('sku', 'LU-001')->firstOrFail();
        $this->owner = User::factory()->create(['role' => 'owner']);
        $this->branch = DB::table('branches')->min('id');
        $this->second = DB::table('branches')->insertGetId(['name' => 'Lake', 'code' => 'LAKE']);
    }

    private function staff(array $permissions): User
    {
        $staff = User::factory()->create(['role' => 'staff']);
        $role = DB::table('roles')->insertGetId(['name' => 'Custom']);
        foreach ($permissions as $permission) {
            DB::table('role_permissions')->insert(['role_id' => $role, 'permission' => $permission]);
        }
        DB::table('branch_roles')->insert(['user_id' => $staff->id, 'branch_id' => $this->branch, 'role_id' => $role]);

        return $staff;
    }

    private function movement(array $changes = []): array
    {
        return $changes + ['branch_id' => $this->branch, 'frame_id' => $this->frame->id, 'type' => 'damage',
            'quantity' => 2, 'reason' => 'Scratched', 'reference' => 'Check 1', 'token' => (string) Str::uuid()];
    }

    public function test_desk_guards_and_legacy_promotion_and_stock_bypasses_are_closed(): void
    {
        $this->get('/admin')->assertRedirect('/staff/login');
        $person = User::factory()->create();
        $this->actingAs($person);
        foreach (['', '/inventory', '/reports', '/reports/export', '/access', '/payments', '/orders', '/catalog', '/settings'] as $uri) {
            $this->get('/admin'.$uri)->assertForbidden();
        }
        $this->post('/admin/inventory', $this->movement())->assertForbidden();
        $this->actingAs($this->owner)->post('/admin/staff', ['email' => $person->email])->assertNotFound();
        $this->assertSame('customer', $person->refresh()->role);
        $this->patch('/admin/frames/'.$this->frame->id.'/stock', ['delta' => 50])->assertNotFound();
        $this->assertSame(14, $this->frame->refresh()->stock);
        $staff = $this->staff(['inventory.view']);
        $this->actingAs($staff)->get('/admin')->assertOk()->assertDontSee('orders.view');
        $this->get('/admin/inventory')->assertOk();
        $this->post('/admin/inventory', $this->movement())->assertForbidden();
        $this->get('/admin/reports')->assertForbidden();
        $this->get('/admin/access')->assertForbidden();
    }

    public function test_branch_adjustments_are_idempotent_and_corrections_linked(): void
    {
        $this->actingAs($this->owner);
        $move = $this->movement();
        $this->post('/admin/inventory', $move)->assertSessionHasNoErrors();
        $this->post('/admin/inventory', $move)->assertSessionHasNoErrors();
        $id = DB::table('stock_movements')->where('type', 'damage')->sole()->id;
        $this->assertSame(12, $this->frame->refresh()->stock);
        $this->post('/admin/inventory', $this->movement(['type' => 'count', 'expected' => 14, 'quantity' => 1]))->assertSessionHasErrors('stock');
        $this->post('/admin/inventory', $this->movement(['type' => 'restore', 'quantity' => 3]))->assertSessionHasErrors('stock');
        $this->post('/admin/inventory', $this->movement(['type' => 'count', 'expected' => 13, 'quantity' => 12]))->assertSessionHasErrors('stock');
        $this->post('/admin/inventory', $this->movement(['type' => 'count', 'expected' => 14, 'quantity' => 12]))->assertSessionHasNoErrors();
        $this->post('/admin/inventory', $this->movement(['type' => 'correction', 'correction_id' => $id, 'quantity' => 1]))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('stock_movements', ['correction_id' => $id, 'quantity' => 1, 'actor_id' => $this->owner->id]);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'physical' => 13, 'reserved' => 0, 'unavailable' => 2, 'available' => 11]);
        $this->assertSame(11, $this->frame->refresh()->stock);
        $this->post('/admin/inventory', $this->movement(['branch_id' => $this->second]))->assertForbidden();
        $this->post('/admin/switch', ['branch_id' => 'all'])->assertRedirect();
        $this->post('/admin/inventory', $this->movement())->assertForbidden();
    }

    public function test_transfer_hold_dispatch_receipt_shortage_and_replay(): void
    {
        $this->actingAs($this->owner);
        $payload = $this->movement(['destination_id' => $this->second, 'quantity' => 5]);
        foreach ([1, 2] as $attempt) {
            $this->post('/admin/transfers', $payload)->assertSessionHasNoErrors();
        }
        $id = DB::table('transfers')->sole()->id;
        $run = fn ($action, $quantity = null, $branch = null) => $this->post('/admin/transfers/'.$id,
            ['branch_id' => $branch ?? $this->branch, 'action' => $action, 'quantity' => $quantity, 'reason' => 'Inspection']);
        $run('dispatch')->assertSessionHasErrors('stock');
        $run('authorize')->assertSessionHasNoErrors();
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'physical' => 14, 'reserved' => 5, 'available' => 9]);
        $run('dispatch')->assertSessionHasNoErrors();
        $run('dispatch')->assertSessionHasNoErrors();
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'physical' => 9, 'reserved' => 0, 'available' => 9]);
        $run('cancel')->assertSessionHasErrors('stock');
        $run('receive', 5)->assertNotFound();
        $this->post('/admin/switch', ['branch_id' => $this->second])->assertRedirect('/admin');
        $run('receive', 6, $this->second)->assertSessionHasErrors('stock');
        $run('receive', 3, $this->second)->assertSessionHasNoErrors();
        $run('receive', 3, $this->second)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('transfers', ['id' => $id, 'status' => 'short', 'received' => 3]);
        $run('reconcile', 1, $this->second)->assertSessionHasNoErrors();
        $run('reconcile', 1, $this->second)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('stock_movements', ['type' => 'shortage', 'quantity' => 1]);
        $this->assertSame(13, $this->frame->refresh()->stock);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'physical' => 4, 'branch_id' => $this->second]);
    }

    public function test_stopping_pickup_hides_stock_without_losing_physical_counts(): void
    {
        $this->actingAs($this->owner);
        $url = '/admin/access/branches/'.$this->branch;
        $settings = ['branch_id' => $this->branch, 'name' => 'Main', 'code' => 'MAIN'];
        $this->post($url, $settings + ['pickup' => false])->assertSessionHasNoErrors();
        $this->assertSame(0, $this->frame->refresh()->stock);
        $this->post('/admin/inventory', $this->movement(['type' => 'receive']))->assertSessionHasNoErrors();
        $this->assertSame(0, $this->frame->refresh()->stock);
        $this->assertDatabaseHas('stock_levels', ['frame_id' => $this->frame->id, 'physical' => 16, 'available' => 16]);
        $this->post($url, $settings + ['pickup' => true])->assertSessionHasNoErrors();
        $this->assertSame(16, $this->frame->refresh()->stock);
    }

    public function test_cancelled_authorized_transfer_releases_exactly_one_hold(): void
    {
        $this->actingAs($this->owner);
        $this->post('/admin/transfers', $this->movement(['destination_id' => $this->second]))->assertSessionHasNoErrors();
        $url = '/admin/transfers/'.DB::table('transfers')->sole()->id;
        foreach (['authorize', 'cancel', 'cancel'] as $action) {
            $this->post($url, ['branch_id' => $this->branch, 'action' => $action, 'reason' => 'Not required'])->assertSessionHasNoErrors();
        }
        $this->assertSame(14, $this->frame->refresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')->where('type', 'unhold')->count());
    }

    private function sale(int $branch, int $total, string $time): void
    {
        // Fixture arguments are branch-local times, including the one-second midnight boundary.
        $time = CarbonImmutable::parse($time, Branding::details($branch)['time_zone'])
            ->setTimezone(config('app.timezone'))->toDateTimeString();
        $order = Order::forceCreate([
            'branch_id' => $branch, 'user_id' => User::factory()->create()->id, 'number' => 'LU-'.Str::random(6),
            'checkout_token' => Str::uuid(), 'name' => 'Synthetic', 'phone' => '0900000000',
            'total' => $total, 'paid' => $total, 'status' => 'completed', 'completed_at' => $time, 'created_at' => $time,
        ]);
        $order->items()->create(['frame_id' => $this->frame->id, 'sku' => 'HISTORICAL', 'name' => 'Original', 'price' => $total, 'quantity' => 1]);
    }

    public function test_reports_and_exports_have_identical_filters_totals_and_permission_checks(): void
    {
        $this->sale($this->branch, 325099, '2026-09-01 23:59:59');
        $this->sale($this->branch, 400000, '2026-09-02 00:00:00');
        $this->sale($this->second, 120000, '2026-09-01 00:00:00');
        $this->actingAs($this->owner);
        $filters = '?type=sales&from=2026-09-01&to=2026-09-01';
        $this->assertEquals(325099, $this->get('/admin/reports'.$filters)->assertOk()->inertiaProps('totals.total'));
        $this->post('/admin/switch', ['branch_id' => 'all']);
        $this->get('/admin')->assertOk();
        $page = $this->get('/admin/reports'.$filters)->assertOk();
        $this->assertEquals(445099, $page->inertiaProps('totals.total'));
        $csv = $this->get('/admin/reports/export'.$filters)->assertOk()->streamedContent();
        $lines = explode("\n", trim($csv));
        $this->assertCount(3, $lines);
        $this->assertEquals(445099, round(100 * array_sum(array_map(fn ($row) => str_getcsv($row, ',', '"', '')[4], array_slice($lines, 1)))));
        $this->assertEquals(845099, $this->get('/admin/reports?type=products')->inertiaProps('totals.gross'));
        foreach (['sales', 'orders', 'payments', 'outstanding', 'refunds', 'branches', 'products', 'stock', 'low', 'movements', 'valuation', 'activity'] as $type) {
            $this->get('/admin/reports?type='.$type)->assertOk();
        }
        $staff = $this->staff(['reports.view', 'orders.view', 'inventory.view']);
        $this->actingAs($staff)->get('/admin/reports'.$filters)->assertOk();
        $this->get('/admin/reports/export'.$filters)->assertForbidden();
        $this->get('/admin/reports?type=sales&branch='.$this->second)->assertForbidden();
        $this->get('/admin/reports?type=valuation')->assertForbidden();
        $this->get('/admin/reports?type=payments')->assertForbidden();
        $this->get('/admin/reports?type=activity')->assertForbidden();
    }

    public function test_inbox_and_mail_recheck_the_recipient_and_branch_at_delivery(): void
    {
        Queue::fake();
        Mail::fake();
        $staff = $this->staff(['orders.view', 'notifications.view']);
        Activity::staff($this->branch, 'orders.view', 'Order ready', '/admin/orders');
        Activity::staff($this->second, 'orders.view', 'Another branch', '/admin/orders');
        $id = DB::table('notifications')->where('user_id', $staff->id)->sole()->id;
        Queue::assertPushed(SendUpdate::class, fn ($job) => $job->id === $id && $job->afterCommit);
        $this->actingAs(User::factory()->create())->post('/notifications/read', ['id' => $id])->assertNotFound();
        $this->actingAs($staff)->get('/notifications')->assertOk()->assertSee('Order ready')->assertDontSee('Another branch');
        $this->post('/notifications/read', ['id' => $id])->assertRedirect();
        $this->assertSame(0, $this->get('/notifications')->inertiaProps('unread'));
        DB::table('branch_roles')->where('user_id', $staff->id)->delete();
        $this->assertSame(0, $this->get('/notifications')->inertiaProps('records.total'));
        (new SendUpdate($id))->handle();
        Mail::assertNothingSent();
    }
}
