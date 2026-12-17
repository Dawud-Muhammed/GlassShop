<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\AccountLink;
use App\Shop\Access;
use App\Shop\Grants;
use Database\Seeders\PermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class AccessTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private int $branch;

    private int $cashier;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->owner = User::factory()->create(['role' => 'owner']);
        $this->branch = DB::table('branches')->value('id');
        $this->cashier = $this->role('Cashier');
    }

    private function role(string $name): int
    {
        return DB::table('roles')->where('name', $name)->value('id');
    }

    private function assign(User $user, int $role, int $branch = 1): void
    {
        DB::table('branch_roles')->insert(['user_id' => $user->id, 'role_id' => $role, 'branch_id' => $branch]);
    }

    private function invite(string $email = 'shop@example.test'): AccountLink
    {
        Notification::fake();
        $this->actingAs($this->owner)->post('/admin/access/invitations', [
            'branch_id' => $this->branch, 'name' => 'Sam', 'email' => $email, 'phone' => '0900000000',
            'grants' => [['branch_id' => $this->branch, 'role_id' => $this->cashier]],
        ])->assertRedirect()->assertSessionHasNoErrors();
        Notification::assertSentOnDemand(AccountLink::class);

        return Notification::sent(new AnonymousNotifiable, AccountLink::class)->sole();
    }

    private function credentials(AccountLink $invite, string $email = 'shop@example.test'): array
    {
        return ['email' => $email, 'token' => $invite->token, 'password' => 'test invitation', 'password_confirmation' => 'test invitation'];
    }

    public function test_hosted_demo_rejects_invitations_to_fictional_inboxes(): void
    {
        Notification::fake();
        $this->app->instance('env', 'demo');
        $this->actingAs($this->owner)->withSession(['_token' => 'csrf'])->post('/admin/access/invitations', [
            '_token' => 'csrf', 'branch_id' => $this->branch, 'name' => 'Sam', 'email' => 'new@example.com', 'phone' => '0900000000',
            'grants' => [['branch_id' => $this->branch, 'role_id' => $this->cashier]],
        ])->assertSessionHasErrors('email');
        $this->assertDatabaseMissing('invitations', ['email' => 'new@example.com']);
        Notification::assertNothingSent();
    }

    public function test_invitation_is_bound_to_email_replaced_on_resend_and_single_use(): void
    {
        $old = $this->invite();
        $this->assertDatabaseHas('invitations', ['digest' => hash('sha256', $old->token)]);
        $this->assertStringNotContainsString($old->token, json_encode(DB::table('audits')->get()));
        $this->get('/admin/access')->assertOk()->assertDontSee($old->token);
        Notification::fake();
        $this->post('/admin/access/invitations/'.$old->invitation.'/resend', ['branch_id' => 1])->assertRedirect();
        $new = Notification::sent(new AnonymousNotifiable, AccountLink::class)->sole();
        $this->assertNotSame($old->token, $new->token);
        $this->post('/logout');
        $this->post('/staff/activate', $this->credentials($old))->assertSessionHasErrors('email');
        $this->post('/staff/activate', $this->credentials($new, 'wrong@example.test'))->assertSessionHasErrors('email');
        $this->post('/staff/activate', $this->credentials($new))->assertRedirect('/admin');
        $staff = User::where('email', 'shop@example.test')->sole();
        $this->assertAuthenticatedAs($staff);
        $this->assertTrue(Access::allows($staff, 'payments.verify', 1));
        $this->assertFalse(Access::allows($staff, 'prescriptions.download', 1));
        $this->post('/logout');
        $this->post('/staff/activate', $this->credentials($new))->assertSessionHasErrors('email');
        $this->assertDatabaseCount('branch_roles', 1);
    }

    public function test_expired_cancelled_and_changed_grants_are_rejected(): void
    {
        $expired = $this->invite();
        $this->travel(24)->hours();
        $this->post('/logout');
        $this->post('/staff/activate', $this->credentials($expired))->assertSessionHasErrors('email');
        $cancel = $this->invite();
        $this->post('/admin/access/invitations/'.$cancel->invitation.'/cancel', ['branch_id' => 1])->assertRedirect();
        $this->post('/logout');
        $this->post('/staff/activate', $this->credentials($cancel))->assertSessionHasErrors('email');
        $changed = $this->invite();
        $this->post('/logout');
        DB::table('role_permissions')->insert(['role_id' => $this->cashier, 'permission' => 'branches.create']);
        $this->post('/staff/activate', $this->credentials($changed))->assertSessionHasErrors('email');
        $this->assertDatabaseCount('branch_roles', 0);
    }

    public function test_seeders_preserve_customizations_and_assignments_and_restore_owner_keys(): void
    {
        $owner = $this->role('Owner');
        DB::table('role_permissions')->whereIn('role_id', [$owner, $this->cashier])->where('permission', 'payments.verify')->delete();
        DB::table('roles')->where('id', $this->cashier)->update(['name' => 'Desk']);
        $this->actingAs($this->owner)->post('/admin/access/roles', ['branch_id' => 1, 'name' => 'Stock counter', 'permissions' => ['inventory.view']])->assertRedirect();
        $staff = User::factory()->create(['role' => 'staff']);
        $this->assign($staff, $this->role('Stock counter'));
        $this->seed(PermissionSeeder::class);
        $this->seed(PermissionSeeder::class);
        $this->assertEqualsCanonicalizing(Access::catalogue(), Grants::roleKeys($owner));
        $this->assertSame($this->cashier, $this->role('Desk'));
        $this->assertNotContains('payments.verify', Grants::roleKeys($this->cashier));
        $this->assertSame(['inventory.view'], Access::permissions($staff, 1));
        $this->assertDatabaseCount('roles', 7);
    }

    public function test_privileges_cannot_leak_across_branches_or_through_role_edits(): void
    {
        $second = DB::table('branches')->insertGetId(['name' => 'Second', 'code' => 'B']);
        $manager = User::factory()->create(['role' => 'staff']);
        $other = User::factory()->create(['role' => 'staff']);
        $this->assign($manager, $this->role('Branch Manager'));
        $this->assign($manager, $this->role('Sales Assistant'), $second);
        $this->assign($other, $this->cashier, $second);
        $this->actingAs($manager);
        $this->get('/admin/access')->assertOk()->assertDontSee($other->email);
        $this->post('/admin/access/team/'.$manager->id.'/roles', ['branch_id' => 1, 'role_id' => $this->cashier, 'assign' => true])->assertForbidden();
        $this->post('/admin/access/team/'.$this->owner->id.'/suspend', ['branch_id' => 1])->assertForbidden();
        $this->post('/admin/access/roles', ['branch_id' => 1, 'name' => 'Escalated', 'permissions' => ['settings.update']])->assertForbidden();
        $data = ['branch_id' => 1, 'name' => 'Edited', 'permissions' => ['orders.view']];
        foreach (['Owner', 'Branch Manager', 'Cashier'] as $name) {
            $this->post('/admin/access/roles/'.$this->role($name), $data)->assertForbidden();
        }
        $this->post('/admin/switch', ['branch_id' => 'all'])->assertForbidden();
        $this->post('/admin/switch', ['branch_id' => 999])->assertForbidden();
        $this->post('/admin/switch', ['branch_id' => $second])->assertRedirect('/admin');
        $this->assertSame($second, Access::active($manager));
        $this->assertFalse(Access::allows($manager, 'payments.verify', $second));
        $this->get('/admin/access')->assertForbidden();
        $this->post('/admin/access/roles', $data)->assertForbidden();
        $this->assertSame('owner', $this->owner->refresh()->role);
    }

    public function test_revocation_suspension_and_reactivation_end_existing_sessions(): void
    {
        $staff = User::factory()->create(['role' => 'staff']);
        $this->assign($staff, $this->cashier);
        $url = '/admin/access/team/'.$staff->id;
        DB::table('sessions')->insert(['id' => 'old-session', 'user_id' => $staff->id, 'payload' => 'fake', 'last_activity' => time()]);
        $this->actingAs($this->owner)->post($url.'/revoke_sessions', ['branch_id' => 1])->assertRedirect();
        $this->assertDatabaseMissing('sessions', ['id' => 'old-session']);
        $this->actingAs($staff->refresh())->get('/admin')->assertRedirect('/staff/login');
        $this->assertGuest();
        $this->actingAs($this->owner)->post($url.'/suspend', ['branch_id' => 1])->assertRedirect();
        $this->assertFalse(Access::allows($staff->refresh(), 'payments.verify', 1));
        $this->post('/logout');
        $credentials = ['email' => $staff->email, 'password' => 'password'];
        $this->post('/staff/login', $credentials)->assertSessionHasErrors('email');
        $this->actingAs($this->owner)->post($url.'/reactivate', ['branch_id' => 1])->assertRedirect();
        $this->post('/logout');
        $this->post('/staff/login', $credentials)->assertRedirect('/admin');
        $this->get('/admin')->assertOk();
        $this->get('/checkout')->assertForbidden();
    }

    public function test_branch_lifecycle_default_switching_and_role_reassignment(): void
    {
        $this->actingAs($this->owner)->post('/admin/access/branches', ['branch_id' => 1, 'name' => 'Second', 'code' => 'B', 'pickup' => true])->assertRedirect();
        $second = DB::table('branches')->where('code', 'B')->value('id');
        $staff = User::factory()->create(['role' => 'staff']);
        $this->assign($staff, $this->cashier);
        $this->post('/admin/switch', ['branch_id' => $second])->assertRedirect();
        $url = '/admin/access/team/'.$staff->id.'/roles';
        $data = ['branch_id' => $second, 'role_id' => $this->role('Sales Assistant')];
        $this->post($url, $data + ['assign' => true])->assertRedirect();
        $this->assertFalse(Access::canSwitch($staff));
        $this->assertSame(1, Access::active($staff));
        $this->assertTrue(Access::allows($staff, 'orders.accept', $second));
        $this->post($url, $data + ['assign' => false])->assertRedirect();
        $this->assertFalse(Access::allows($staff, 'orders.accept', $second));
        $this->post('/admin/access/branches/'.$second, ['branch_id' => $second, 'deactivate' => true])->assertRedirect();
        $this->assertDatabaseHas('branches', ['id' => $second, 'active' => false]);
        $this->assertNotContains($second, Access::branches($this->owner));
        $this->assertContains($second, Access::combined($this->owner));
        $this->post('/admin/access/branches/'.$second, ['branch_id' => 1, 'deactivate' => true])->assertForbidden();
        $this->post('/admin/access/branches/1', ['branch_id' => 1, 'deactivate' => true])->assertSessionHasErrors('branch');
        $this->post('/admin/access/branches/'.$second, ['branch_id' => 1, 'reactivate' => true])->assertRedirect();
        $this->assertDatabaseHas('branches', ['id' => $second, 'active' => true]);
        $this->post('/admin/switch', ['branch_id' => 'all'])->assertRedirect();
        $this->post('/admin/access/roles', ['branch_id' => 1, 'name' => 'No scope', 'permissions' => ['orders.view']])->assertForbidden();
    }

    public function test_password_recovery_and_session_rotation(): void
    {
        Notification::fake();
        $customer = User::factory()->create();
        $this->post('/forgot-password', ['email' => $customer->email])->assertRedirect();
        $link = Notification::sent($customer, AccountLink::class)->sole();
        $credentials = $this->credentials($link, $customer->email);
        $this->post('/reset-password', $credentials)->assertRedirect('/login');
        $this->post('/reset-password', $credentials)->assertSessionHasErrors('email');
        $this->assertTrue(Hash::check('test invitation', $customer->refresh()->password));
        $this->post('/login', ['email' => $customer->email, 'password' => 'test invitation'])->assertRedirect('/');
        $this->post('/account/sessions', ['current_password' => 'wrong'])->assertSessionHasErrors('current_password');
        $this->post('/account/sessions', ['current_password' => 'test invitation'])->assertRedirect();
        $this->get('/account')->assertOk();
        $this->post('/account/password', ['current_password' => 'test invitation', 'password' => 'another test pass', 'password_confirmation' => 'another test pass'])->assertRedirect();
        $this->get('/account')->assertOk();
        $this->assertTrue(Hash::check('another test pass', $customer->refresh()->password));
    }

    public function test_suspending_an_inviter_stops_mail_and_blocks_activation_even_if_it_was_already_sent(): void
    {
        $manager = User::factory()->create(['role' => 'staff']);
        $this->assign($manager, $this->role('Branch Manager'));
        Notification::fake();
        $this->actingAs($manager)->post('/admin/access/invitations', [
            'branch_id' => 1, 'name' => 'Ruth', 'email' => 'shop@example.test', 'phone' => '0900000000',
            'grants' => [['branch_id' => 1, 'role_id' => $this->cashier]],
        ])->assertRedirect()->assertSessionHasNoErrors();
        $address = Notification::route('mail', 'shop@example.test');
        $invite = Notification::sent($address, AccountLink::class)->sole();
        $this->assertTrue($invite->shouldSend($address, 'mail'));
        $this->actingAs($this->owner)->post('/admin/access/team/'.$manager->id.'/suspend', ['branch_id' => 1])->assertRedirect();
        $this->assertFalse($invite->shouldSend($address, 'mail'));
        $this->post('/logout');
        $this->post('/staff/activate', $this->credentials($invite))->assertSessionHasErrors('email');
        $this->assertDatabaseMissing('users', ['email' => 'shop@example.test']);
    }

    public function test_account_wide_powers_and_assigned_roles_cannot_be_used_to_evade_delegation(): void
    {
        $second = DB::table('branches')->insertGetId(['name' => 'Harbor', 'code' => 'HBR']);
        $manager = User::factory()->create(['role' => 'staff']);
        $member = User::factory()->create(['role' => 'staff']);
        $this->assign($manager, $this->role('Branch Manager'));
        $this->assign($member, $this->cashier);
        $this->assign($member, $this->role('Optician'), $second);
        $this->actingAs($manager);
        $url = '/admin/access/team/'.$member->id;
        foreach (['suspend', 'reactivate', 'revoke_sessions', 'update'] as $action) {
            $this->post($url.'/'.$action, ['branch_id' => 1])->assertForbidden();
        }
        $this->post($url.'/roles', ['branch_id' => 1, 'role_id' => $this->role('Owner'), 'assign' => true])->assertForbidden();
        $this->post($url.'/roles', ['branch_id' => 1, 'role_id' => $this->role('Optician'), 'assign' => true])->assertForbidden();
        $this->post('/admin/access/branches/1', ['branch_id' => 1, 'name' => 'Bahir Dar', 'code' => 'MAIN', 'pickup' => true, 'manager_id' => $manager->id])->assertForbidden();
        $this->assertDatabaseMissing('branch_roles', ['role_id' => $this->role('Optician'), 'branch_id' => 1]);
        $this->assertNull($member->refresh()->suspended_at);
    }

    public function test_combined_reporting_only_includes_branches_granting_consolidated_access(): void
    {
        $one = 1;
        $two = DB::table('branches')->insertGetId(['name' => 'Harbor', 'code' => 'HBR']);
        $three = DB::table('branches')->insertGetId(['name' => 'Centre', 'code' => 'CTR']);
        $analyst = User::factory()->create(['role' => 'staff']);
        $this->actingAs($this->owner)->post('/admin/access/roles', [
            'branch_id' => 1, 'name' => 'Analyst', 'permissions' => ['reports.view', 'reports.consolidate', 'branches.switch', 'orders.view'],
        ])->assertRedirect();
        $this->assign($analyst, $this->role('Analyst'), $one);
        $this->assign($analyst, $this->role('Analyst'), $two);
        $this->assign($analyst, $this->cashier, $three);
        $this->actingAs($analyst)->post('/admin/switch', ['branch_id' => 'all'])->assertRedirect();
        $this->assertEqualsCanonicalizing([$one, $two], Access::combined($analyst));
        $this->get('/admin/reports?type=orders&branch='.$three)->assertForbidden();
        $this->get('/admin/reports?type=orders&branch='.$two)->assertOk();
        $this->get('/admin/reports/export?type=orders&branch='.$two)->assertForbidden();
    }
}
