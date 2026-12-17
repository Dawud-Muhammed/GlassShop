<?php

namespace Tests\Feature;

use App\Jobs\SendUpdate;
use App\Models\Frame;
use App\Models\User;
use App\Notifications\AccountLink;
use App\Shop\Activity;
use App\Shop\Branding;
use App\Shop\CurrencyCutover;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class BusinessSettingsTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/admin/settings/revision';

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    private function change(int $version, array $values, string $operation = 'publish', string $scope = 'business', array $extra = [])
    {
        return $this->post(self::URL, $extra + ['branch_id' => 1, 'scope' => $scope, 'settings_json' => json_encode($values), 'reason' => 'Test update', 'version' => $version, 'operation' => $operation]);
    }

    private function bootstrapOwner(string $email)
    {
        return $this->artisan('luma:owner '.$email)
            ->expectsQuestion('Owner name', 'Owner')
            ->expectsQuestion('New password (12 to 72 characters)', 'test-only pass')
            ->expectsQuestion('Repeat password', 'test-only pass');
    }

    public function test_homepage_defaults_to_two_lines_and_preserves_three_line_campaigns(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $default = ['Frames for', 'every mood'];
        $campaign = ['Your style', 'your frames', 'your way'];
        $this->assertSame($default, Branding::details()['hero']);
        $this->assertSame($default, $this->get('/admin/settings')->inertiaProps('central.published.hero'));

        $this->change(0, ['hero' => $campaign], 'draft')->assertSessionHasNoErrors();
        $this->assertSame($default, Branding::details()['hero']);
        $this->change(1, [])->assertSessionHasNoErrors();
        $this->change(2, ['name' => 'Summer Optical'])->assertSessionHasNoErrors();
        $this->assertSame($campaign, Branding::details()['hero']);

        $this->change(3, ['hero' => ['Try on', 'something new', '']])->assertSessionHasNoErrors();
        $this->assertSame(['Try on', 'something new'], Branding::details()['hero']);
        $this->change(4, [], 'restore', 'business', ['restore' => 2])->assertSessionHasNoErrors();
        $this->assertSame($campaign, Branding::details()['hero']);
        $this->post('/admin/settings/content', ['branch_id' => 1, 'version' => 5, 'hero' => $default, 'delivery_enabled' => true])->assertSessionHasNoErrors();
        $this->assertSame($default, Branding::details()['hero']);
    }

    public function test_headline_requires_two_nonempty_lines_and_allows_at_most_three(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $this->change(0, ['hero' => ['One']])->assertSessionHasErrors('hero');
        $this->change(0, ['hero' => ['One', '', 'Three']])->assertSessionHasErrors('hero.1');
        $this->change(0, ['hero' => ['One', 'Two', str_repeat('a', 19)]])->assertSessionHasErrors('hero.2');
        $this->change(0, ['hero' => ['One', 'Two', 'Three', 'Four']])->assertSessionHasErrors('hero');
        $this->change(0, ['hero' => ['One', 'Two']])->assertSessionHasNoErrors();
        $this->assertSame(['One', 'Two'], Branding::details()['hero']);
    }

    public function test_seeded_frames_never_open_an_unclaimed_installation(): void
    {
        $this->seed();
        $this->assertDatabaseCount('users', 0);
        $this->assertTrue(Frame::exists());
        $this->get('/')->assertStatus(503)
            ->assertSeeText('This shop is being set up')->assertSeeText('Staff sign-in')
            ->assertDontSeeText(Frame::firstOrFail()->name)
            ->assertHeader('Retry-After', '3600')->assertHeader('X-Robots-Tag', 'noindex, noarchive');
        $this->get('/register')->assertStatus(503);
        $this->post('/register', ['name' => 'Preview', 'email' => 'new@example.test', 'password' => 'local sample', 'password_confirmation' => 'local sample'])->assertStatus(503);
        $this->assertDatabaseCount('users', 0);
        $this->bootstrapOwner('new@example.test')->assertSuccessful();
        $this->get('/')->assertStatus(503);
        $this->actingAs(User::sole());
        $this->assertSame(1, $this->get('/admin/settings')->inertiaProps('step'));
        $this->assertStringContainsString('add a destination', implode(' ', $this->get('/admin/settings')->inertiaProps('setupWarnings')));
        DB::table('branches')->where('id', 1)->update(['pickup' => false]);
        $this->assertStringContainsString('Enable pickup', implode(' ', $this->get('/admin/settings')->inertiaProps('setupWarnings')));
    }

    public function test_financial_policy_requires_grants_in_every_active_branch(): void
    {
        $staff = User::factory()->create(['role' => 'staff']);
        $branch = DB::table('branches')->insertGetId(['name' => 'Second', 'code' => 'SAMPLE']);
        $role = DB::table('roles')->insertGetId(['name' => 'Regional accounting']);
        foreach (['settings.view', 'settings.finance', 'settings.publish'] as $permission) {
            DB::table('role_permissions')->insert(['role_id' => $role, 'permission' => $permission]);
        }
        DB::table('branch_roles')->insert(['user_id' => $staff->id, 'branch_id' => 1, 'role_id' => $role]);
        $this->actingAs($staff);
        $this->change(0, ['tax_bps' => 1000])->assertForbidden();
        $this->assertNull($this->get('/admin/settings')->inertiaProps('central'));
        DB::table('branch_roles')->insert(['user_id' => $staff->id, 'branch_id' => $branch, 'role_id' => $role]);
        $this->change(0, ['tax_bps' => 1000])->assertSessionHasNoErrors();
        $this->assertSame(1000, Branding::details()['tax_bps']);
        $this->change(1, ['currency' => 'GBP'])->assertForbidden();
    }

    public function test_changing_currency_requires_replacement_delivery_and_lens_charges(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $lenses = Branding::details()['lens_options'];
        $lenses[1]['amount'] = 2550;
        $this->change(0, ['lens_options' => $lenses, 'delivery_fee' => 1500])->assertSessionHasNoErrors();
        $cutover = ['prices' => [], 'etag' => CurrencyCutover::review()['etag'], 'confirmed' => true];
        $change = fn ($data, $charges) => $this->change(1, ['currency' => 'GBP'] + $data, 'publish', 'business', ['cutover' => $cutover + ['charges' => $charges]]);
        $change([], [])->assertSessionHasErrors('charges');
        $change([], ['delivery' => 1500])->assertSessionHasErrors('charges');
        $change([], ['delivery' => 1500, 'lens-single-vision' => 650])->assertSessionHasErrors('charges');
        $this->assertSame('ETB', Branding::details()['currency']);
        $this->assertSame(2550, Branding::details()['lens_options'][1]['amount']);
        $lenses[1]['amount'] = 650;
        $change(['delivery_fee' => 0, 'lens_options' => $lenses], ['delivery' => 0, 'lens-single-vision' => 650])->assertSessionHasNoErrors();
        $this->assertSame('GBP', Branding::details()['currency']);
        $this->assertSame(650, Branding::details()['lens_options'][1]['amount']);
        $this->assertSame(0, Branding::details()['delivery_fee']);
    }

    public function test_only_first_activation_starts_a_private_resumable_setup(): void
    {
        $this->get('/')->assertStatus(503);
        $this->bootstrapOwner('first@example.test')->assertSuccessful();
        $this->bootstrapOwner('second@example.test')->assertFailed();
        $this->assertDatabaseCount('users', 1);
        $this->get('/')->assertStatus(503)->assertHeader('X-Robots-Tag', 'noindex, noarchive');
        $owner = User::sole();
        $this->actingAs($owner);
        $this->assertSame(1, $this->get('/admin/settings')->inertiaProps('step'));
        $this->change(0, ['name' => 'Private Preview'])->assertSessionHasNoErrors();
        $this->post('/logout');
        $this->get('/staff/login')->assertDontSee('Private Preview');
        $this->get('/register')->assertStatus(503);
        $this->actingAs($owner);
        $this->post('/admin/settings/setup', ['branch_id' => 1, 'step' => 8, 'confirmed' => true, 'version' => 1])->assertSessionHasErrors('step');
        for ($step = 2; $step <= 8; $step++) {
            if ($step === 8) {
                $this->post('/admin/settings/setup', ['branch_id' => 1, 'step' => 8, 'confirmed' => false, 'version' => 7])->assertSessionHasErrors('confirmed');
            }
            $this->post('/admin/settings/setup', ['branch_id' => 1, 'step' => $step, 'confirmed' => true, 'version' => $step - 1])->assertSessionHasNoErrors();
        }
        $this->assertNull($this->get('/admin/settings')->inertiaProps('step'));
        $this->post('/admin/settings/setup', ['branch_id' => 1, 'step' => 1, 'version' => 8])->assertForbidden();
        $this->post('/logout');
        $this->get('/')->assertOk()->assertSee('Private Preview');
    }

    public function test_draft_version_conflicts_private_assets_and_restore_without_losing_other_namespaces(): void
    {
        Storage::fake('local');
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        Branding::settings()->update(['content' => json_encode(['discovery' => ['example' => 'editor-only']])]);
        $file = UploadedFile::fake()->image('logo.png');
        $bytes = $file->get();
        $hash = hash('sha256', $bytes);
        $this->change(0, ['name' => 'Copper Optical', 'sender' => 'The Shop', 'reply_to' => 'reply@example.test', 'promotion' => 'Spring launch'], 'draft', 'business', ['logo' => $file])->assertSessionHasNoErrors();
        $this->get('/')->assertDontSee('Spring launch')->assertDontSee('editor-only');
        $this->assertSame('GlassShop', Branding::details()['name']);
        $this->get('/shop-logo/'.$hash)->assertNotFound();
        $this->get('/admin/settings/images/shop-logo/'.$hash)->assertOk()->assertContent($bytes);
        $this->change(0, ['name' => 'Old edit'])->assertSessionHasErrors('version');
        $this->change(1, [])->assertSessionHasNoErrors();
        $this->assertSame('Copper Optical', Branding::details()['name']);
        $this->assertSame('The Shop', Branding::mail()['sender']);
        $this->get('/')->assertSee('Spring launch')->assertDontSee('reply@example.test')->assertDontSee('editor-only');
        $this->assertSame('editor-only', Branding::settings()->value('content->discovery->example'));
        $this->get('/shop-logo/'.$hash)->assertOk()->assertContent($bytes);
        $this->change(2, ['name' => 'New brand'], 'publish', 'business', ['reset_logo' => true])->assertSessionHasNoErrors();
        $this->get('/shop-logo/'.$hash)->assertNotFound();
        $this->get('/shop-history/logo/'.$hash)->assertOk()->assertContent($bytes);
        $this->change(3, [], 'restore', 'business', ['restore' => 2])->assertSessionHasNoErrors();
        $this->assertSame('Copper Optical', Branding::details()['name']);
        $this->get('/shop-logo/'.$hash)->assertOk()->assertContent($bytes);
        $versions = $this->get('/admin/settings')->inertiaProps('central.history');
        $this->assertSame([4, 3, 2, 0], array_column($versions, 'version'));
        $this->assertDatabaseHas('audits', ['action' => 'settings.restore', 'branch_id' => 1]);
        $this->assertStringNotContainsString('reply@example.test', json_encode(DB::table('audits')->get()));
        $this->actingAs(User::factory()->create());
        $this->get('/shop-history/logo/'.$hash)->assertForbidden();
        $this->get('/admin/settings/images/shop-logo/'.$hash)->assertForbidden();
    }

    public function test_branch_permissions_inheritance_and_local_dates(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $this->change(0, ['time_zone' => 'Europe/London', 'pickup' => 'Bring your code', 'country' => 'GB', 'dial_code' => '+44'])->assertSessionHasNoErrors();
        $staff = User::factory()->create(['role' => 'staff']);
        DB::table('branch_roles')->insert(['user_id' => $staff->id, 'branch_id' => 1, 'role_id' => DB::table('roles')->where('template', 'Branch Manager')->value('id')]);
        $this->actingAs($staff);
        $this->get('/admin/settings')->assertOk()->assertDontSee('cutover_json');
        $this->change(1, ['country' => 'AE'])->assertForbidden();
        $this->change(1, ['currency' => 'AED'], 'publish', 'branch')->assertForbidden();
        $this->change(1, ['closures' => '2027-02-29'], 'publish', 'branch')->assertSessionHasErrors('closures');
        $this->change(1, ['time_zone' => 'Asia/Dubai', 'pickup' => 'Check in', 'closures' => '2028-02-29'], 'publish', 'branch')->assertSessionHasNoErrors();
        $this->assertSame('Europe/London', Branding::details()['time_zone']);
        $this->assertSame('Asia/Dubai', Branding::details(1)['time_zone']);
        $this->assertSame('GB', Branding::details(1)['country']);
        $this->assertSame('Check in', Branding::details(1)['pickup']);
        $this->change(2, [], 'restore', 'branch', ['restore' => 0])->assertForbidden();
        $this->change(2, [], 'publish', 'branch')->assertSessionHasNoErrors();
        $this->assertSame('Bring your code', Branding::details(1)['pickup']);
        $this->assertSame('Europe/London', Branding::details(1)['time_zone']);
    }

    public function test_currency_cutover_requires_explicit_review_current_prices_and_costs(): void
    {
        $this->seed();
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $frame = Frame::firstOrFail();
        $frame->forceFill(['cost' => 40000])->save();
        $region = ['country' => 'GB', 'currency' => 'GBP', 'dial_code' => '+44', 'time_zone' => 'Europe/London'];
        $this->change(0, $region)->assertSessionHasErrors('confirmed');
        $review = CurrencyCutover::review();
        $prices = $review['catalogue']->mapWithKeys(fn ($item) => [$item->id => ['selling_price' => 6500, 'discount_price' => 6400]])->all();
        $input = ['prices' => $prices, 'etag' => $review['etag'], 'confirmed' => true];
        $this->change(0, $region, 'publish', 'business', ['cutover' => $input])->assertSessionHasErrors('currency');
        $this->assertSame('ETB', Branding::details()['currency']);
        $input['prices'][$frame->id]['cost'] = 2500;
        $frame->forceFill(['cost' => 50000])->save();
        $this->change(0, $region, 'publish', 'business', ['cutover' => $input])->assertSessionHasErrors('currency');
        $input['etag'] = CurrencyCutover::review()['etag'];
        $id = DB::table('payment_methods')->insertGetId(['provider' => 'Example', 'holder' => 'Shop', 'account' => 'Test', 'instructions' => 'Test', 'branch_id' => 1, 'created_at' => now()]);
        $this->change(0, $region, 'publish', 'business', ['cutover_json' => json_encode($input)])->assertSessionHasErrors('currency');
        DB::table('payment_methods')->where('id', $id)->update(['active' => false]);
        $this->change(0, $region, 'publish', 'business', ['cutover_json' => json_encode($input)])->assertSessionHasNoErrors();
        $this->assertSame('GBP', Branding::details()['currency']);
        $this->assertSame(6400, $frame->fresh()->price);
        $this->assertSame(2500, $frame->fresh()->cost);
        $this->assertSame((string) $id, (string) Branding::settings()->value('content->last_currency_method_id'));
        $this->change(1, [], 'restore', 'business', ['restore' => 0])->assertSessionHasErrors('confirmed');
        $this->assertSame('GBP', Branding::details()['currency']);
    }

    public function test_settings_accept_valid_country_and_money_formats_and_guard_input(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $this->change(0, ['primary' => '#ffffff'])->assertSessionHasErrors('primary');
        $this->change(0, ['unknown' => '<script>'])->assertForbidden();
        $this->change(0, ['public_url' => 'javascript:alert(1)'])->assertSessionHasErrors('public_url');
        $this->change(0, ['decimal_separator' => ',', 'group_separator' => ','])->assertSessionHasErrors('group_separator');
        $this->change(0, ['tax_bps' => -12])->assertSessionHasErrors('tax_bps');
        foreach ([['AE', 'AED', 2, 'Asia/Dubai', '+971'], ['JP', 'JPY', 0, 'Asia/Tokyo', '+81'], ['BH', 'BHD', 3, 'Asia/Bahrain', '+973']] as $version => [$country,$currency,$precision,$time_zone,$dial_code]) {
            $region = compact('country', 'currency', 'precision', 'time_zone', 'dial_code');
            $input = ['prices' => [], 'etag' => CurrencyCutover::review()['etag'], 'confirmed' => true];
            $this->change($version, $region, 'publish', 'business', ['cutover' => $input])->assertSessionHasNoErrors();
            foreach ($region as $key => $value) {
                $this->assertSame($value, Branding::details()[$key]);
            }
        }
    }

    public function test_mail_templates_remain_private_and_updates_are_idempotent(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'owner']));
        $this->change(0, ['sender' => 'Example shop', 'update_intro' => 'Private update', 'reply_to' => 'reply@example.test', 'reset_intro' => 'Private notice'])->assertSessionHasNoErrors();
        $recipient = User::factory()->create();
        $mail = (new AccountLink('synthetic-link'))->toMail($recipient);
        $this->assertSame('Example shop', $mail->from[1]);
        $this->assertStringContainsString('Private notice', (string) $mail->render());
        $this->get('/')->assertDontSee('Private update')->assertDontSee('Private notice');
        Queue::fake();
        Activity::notify($recipient->id, 'Order ready', '/orders');
        $job = new SendUpdate(DB::table('notifications')->sole()->id);
        $job->handle();
        $job->handle();
        $messages = Mail::mailer()->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);
        $this->assertStringContainsString('Private update', $messages->first()->getOriginalMessage()->getHtmlBody());
    }
}
