<?php

namespace Tests\Feature;

use App\Models\Frame;
use App\Models\User;
use App\Notifications\VerifyAddress;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class AccountTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_hosted_verification_is_unavailable_for_reserved_addresses_only(): void
    {
        Notification::fake();
        $this->app->instance('env', 'demo');
        $sample = User::factory()->unverified()->create(['email' => 'sample@example.com']);
        $this->actingAs($sample)->get('/account')->assertInertia(fn (Assert $page) => $page->where('canVerifyEmail', false));
        $this->withSession(['_token' => 'csrf'])->post('/account/email/send', ['_token' => 'csrf'])->assertSessionHasErrors('code');
        Notification::assertNothingSent();

        $customer = User::factory()->unverified()->create(['email' => 'customer@shop.com']);
        $this->actingAs($customer)->get('/account')->assertInertia(fn (Assert $page) => $page->where('canVerifyEmail', true));
        $this->withSession(['_token' => 'csrf'])->post('/account/email/send', ['_token' => 'csrf'])->assertSessionHasNoErrors();
        Notification::assertSentTo($customer, VerifyAddress::class);
    }

    public function test_guest_can_create_an_account_mid_checkout_and_cannot_choose_a_privileged_role(): void
    {
        $this->seed();
        User::factory()->create(['role' => 'owner']);
        $frame = Frame::firstOrFail();
        $this->put('/bag/'.$frame->id, ['quantity' => 2]);
        $this->get('/checkout')->assertRedirect('/login');
        $this->get('/register')->assertInertia(fn (Assert $page) => $page->component('Account')->where('register', true));
        $this->post('/register', [
            'name' => 'Sam', 'email' => 'Sample@EXAMPLE.test', 'role' => 'owner', 'is_owner' => true, 'permissions' => ['staff.invite'], 'branch_id' => 1, 'grants' => [['role_id' => 1, 'branch_id' => 1]],
            'password' => 'synthetic example', 'password_confirmation' => 'synthetic example',
        ])->assertSessionHasErrors(['role', 'is_owner', 'permissions', 'branch_id', 'grants']);
        $this->assertGuest();
        $this->assertDatabaseMissing('users', ['email' => 'sample@example.test']);
        $this->post('/register', [
            'name' => 'Sam', 'email' => 'Sample@EXAMPLE.test',
            'password' => 'synthetic example', 'password_confirmation' => 'synthetic example',
        ])->assertRedirect('/checkout');
        $this->assertDatabaseHas('users', ['email' => 'sample@example.test', 'role' => 'customer']);
        $this->assertDatabaseCount('branch_roles', 0);
        $this->get('/checkout')->assertInertia(fn (Assert $page) => $page->component('Checkout')->where('bagCount', 2)->where('items.0.quantity', 2));
        $this->get('/admin')->assertForbidden();
        $this->post('/logout')->assertRedirect('/')->assertSessionMissing('bag');
        $this->assertGuest();
    }

    public function test_sign_in_returns_to_checkout_and_private_orders_are_isolated(): void
    {
        $this->seed();
        $user = User::factory()->create(['email' => 'one@example.test', 'password' => 'synthetic example']);
        $this->put('/bag/'.Frame::firstOrFail()->id, ['quantity' => 1]);
        $this->get('/checkout')->assertRedirect('/login');
        $this->post('/login', ['email' => 'one@example.test', 'password' => 'bad'])->assertSessionHasErrors('email');
        $this->post('/login', ['email' => 'One@example.test', 'password' => 'synthetic example'])->assertRedirect('/checkout');
        $this->assertAuthenticatedAs($user);
        $this->post('/orders', ['branch_id' => 1, 'fulfillment' => 'pickup', 'token' => $this->get('/checkout')->inertiaProps('token'), 'name' => 'Sam', 'phone' => '0900000000'])->assertRedirect('/orders');
        $this->get('/orders')->assertInertia(fn (Assert $page) => $page->component('Orders')->has('orders', 1)->missing('orders.0.prescription_path')->missing('orders.0.checkout_token'));
        $this->actingAs(User::factory()->create())->get('/orders')->assertInertia(fn (Assert $page) => $page->has('orders', 0));
    }

    public function test_owner_setup_creates_a_new_login_and_never_promotes_an_existing_account(): void
    {
        $create = fn () => $this->artisan('luma:owner owner@example.test')
            ->expectsQuestion('Owner name', 'Demo')
            ->expectsQuestion('New password (12 to 72 characters)', 'synthetic owner')
            ->expectsQuestion('Repeat password', 'synthetic owner');
        $create()->assertSuccessful();
        $create()->assertFailed();
        $this->assertDatabaseCount('users', 1);
        $this->post('/login', ['email' => 'owner@example.test', 'password' => 'synthetic owner'])->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->post('/staff/login', ['email' => 'owner@example.test', 'password' => 'synthetic owner'])->assertRedirect('/admin');
        $this->get('/admin')->assertOk();
    }
}
