<?php

namespace Tests\Feature;

use App\Http\Middleware\HandleInertiaRequests;
use App\Models\Frame;
use App\Models\User;
use App\Notifications\VerifyAddress;
use App\Shop\Activity;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class StorefrontTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::fake('local');
        $this->seed();
        User::factory()->create(['role' => 'owner']);
    }

    public function test_store_bag_partial_visits_skip_the_catalogue_and_keep_live_totals(): void
    {
        $frame = Frame::firstOrFail();
        $this->get('/')->assertOk()->assertSee('Frames for');
        $this->put('/bag/'.$frame->id, ['quantity' => 1, 'expected_price' => $frame->price])
            ->assertSessionHasNoErrors();
        DB::enableQueryLog();
        $this->get('/', [
            'X-Inertia' => 'true',
            'X-Inertia-Version' => app(HandleInertiaRequests::class)->version(request()),
            'X-Inertia-Partial-Component' => 'Store',
            'X-Inertia-Partial-Data' => 'bag,bagItems,bagCount,preferredBranch,errors,success',
        ])->assertOk()->assertJsonPath('props.bagCount', 1)
            ->assertJsonPath('props.bagItems.0.frame.id', $frame->id)
            ->assertJsonMissingPath('props.frames');
        $this->assertFalse(collect(DB::getQueryLog())->contains(
            fn ($q) => str_contains($q['query'], 'from "frames"') && str_contains($q['query'], 'order by "id" asc')
                && ! str_contains($q['query'], ' in (')
        ));
        DB::disableQueryLog();
    }

    public function test_store_reloads_choices_after_rejection_and_remembers_only_confirmed_pickup_preferences(): void
    {
        $frame = Frame::orderBy('id')->firstOrFail();
        $branch = DB::table('stock_levels')->where('frame_id', $frame->id)->where('available', '>', 0)->value('branch_id');
        $url = '/bag/'.$frame->id;
        $change = ['quantity' => 1, 'branch_id' => $branch];
        $this->from('/')->put($url, $change + ['expected_price' => $frame->price + 1])
            ->assertSessionHasErrors('quantity')->assertSessionMissing('bag')->assertSessionMissing('preferred_branch');
        $this->withCookie(config('session.cookie'), session()->getId())->get('/', [
            'X-Inertia' => 'true',
            'X-Inertia-Version' => app(HandleInertiaRequests::class)->version(request()),
            'X-Inertia-Partial-Component' => 'Store',
            'X-Inertia-Partial-Data' => 'bag,bagItems,bagCount,preferredBranch,errors,success',
        ])->assertOk()->assertJsonPath('props.errors.quantity', 'The price changed. Review the updated price and retry.')
            ->assertJsonPath('props.frames.0.id', $frame->id)
            ->assertJsonPath('props.frames.0.price', $frame->price)->assertJsonPath('props.bagCount', 0);
        $this->put($url, $change + ['expected_price' => $frame->price])
            ->assertSessionHasNoErrors()->assertSessionHas('preferred_branch', $branch);
        $this->put($url, ['quantity' => 2, 'branch_id' => 99999])
            ->assertSessionHasErrors('branch_id')->assertSessionHas('bag', [$frame->id => 1])
            ->assertSessionHas('preferred_branch', $branch);
        $this->put($url, ['quantity' => 0])->assertSessionHas('preferred_branch', $branch);
    }

    public function test_initial_store_markup_prefers_an_in_stock_finish_and_retains_the_branch(): void
    {
        [$first, $other] = Frame::orderBy('id')->limit(2)->get()->all();
        $first->forceFill(['stock' => 0])->save();
        $other->forceFill(['product_id' => $first->product_id])->save();
        $path = '/products/'.$first->product->slug.'?sku='.$other->sku;
        $this->get('/')->assertOk()->assertSee('href="'.$path.'"', false);
        $branch = DB::table('stock_levels')->where('frame_id', $other->id)->where('available', '>', 0)->value('branch_id');
        $this->get('/?branch='.$branch)->assertOk()->assertSee('href="'.$path.'&amp;branch='.$branch.'"', false);
    }

    public function test_product_links_expose_only_live_options_and_public_branch_stock(): void
    {
        [$frame, $alternative, $hidden] = Frame::orderBy('id')->limit(3)->get()->all();
        $alternative->forceFill(['product_id' => $frame->product_id])->save();
        $hidden->forceFill(['product_id' => $frame->product_id, 'available' => false, 'finish' => 'Private sample'])->save();
        $response = $this->get('/products/'.$frame->product->slug.'?sku='.$frame->sku)
            ->assertOk()->assertDontSee('Private sample');
        $variants = $response->inertiaProps('variants');
        $this->assertSame([$frame->id, $alternative->id], array_column($variants, 'id'));
        $this->assertSame($response->inertiaProps('frame.locations'), $variants[0]['locations']);
        $this->assertNotEmpty($variants[1]['locations']);
        $this->assertSame(['id', 'name'], array_keys($variants[1]['locations'][0]));
        $this->assertArrayNotHasKey('cost', $variants[1]);
        $this->get('/products/'.$frame->product->slug.'?sku='.$hidden->sku)->assertNotFound();
    }

    public function test_saved_items_survive_sign_in_without_becoming_another_shoppers_items(): void
    {
        $frame = Frame::firstOrFail();
        $url = '/saved/'.$frame->id;
        $one = User::factory()->create(['password' => 'synthetic password']);
        $this->put($url, ['saved' => true])->assertSessionHas('saved', [$frame->id]);
        $this->post('/login', ['email' => $one->email, 'password' => 'synthetic password'])->assertSessionMissing('saved');
        $this->assertSame($frame->id, $this->get('/saved')->inertiaProps('frames.0.id'));
        $this->put($url, ['saved' => true])->assertSessionHasNoErrors();
        $this->assertSame([$frame->id], $this->get('/saved')->inertiaProps('saved'));
        Storage::disk('local')->assertExists("favorites/$one->id.enc");
        $this->post('/logout')->assertRedirect('/');
        $this->assertSame([], $this->get('/saved')->inertiaProps('frames'));
        $this->assertSame([], $this->actingAs(User::factory()->create())->get('/saved')->inertiaProps('saved'));
        $frame->product()->update(['status' => 'archived']);
        $response = $this->actingAs($one)->get('/saved')->assertOk();
        $this->assertSame([], $response->inertiaProps('frames'));
        $this->assertSame([$frame->id], $response->inertiaProps('retired'));
        $this->put($url, ['saved' => true])->assertNotFound();
        $this->put($url, ['saved' => false])->assertSessionHasNoErrors();
        $this->assertSame([], $this->get('/saved')->inertiaProps('saved'));
    }

    public function test_bag_rejects_stale_price_cross_product_swaps_and_retired_variants(): void
    {
        $first = Frame::firstOrFail();
        $other = Frame::where('product_id', '<>', $first->product_id)->firstOrFail();
        $alternate = $first->replicate();
        $alternate->sku = 'BAG-TEST-SKU';
        $alternate->save();
        $this->put('/bag/'.$first->id, ['quantity' => 1, 'expected_price' => $first->price + 1])->assertSessionHasErrors('quantity')->assertSessionMissing('bag');
        $this->put('/bag/'.$first->id, ['quantity' => 1, 'expected_price' => $first->price])->assertSessionHasNoErrors();
        $swap = ['quantity' => 1, 'replace' => $first->id];
        $this->put('/bag/'.$other->id, $swap)->assertSessionHasErrors('quantity')->assertSessionHas('bag', [$first->id => 1]);
        $this->put('/bag/'.$alternate->id, $swap)->assertSessionHasNoErrors()->assertSessionHas('bag', [$alternate->id => 1]);
        $this->put('/bag/'.$alternate->id, $swap)->assertSessionHasErrors('quantity');
        $this->put('/bag-branch', ['branch_id' => 1])->assertSessionHas('preferred_branch', 1);
        $this->put('/bag-branch', ['branch_id' => 9999])->assertSessionHasErrors('branch_id')->assertSessionHas('preferred_branch', 1);
        $this->assertCount(2, $this->get('/bag')->inertiaProps('bagItems.0.variants'));
        $first->product()->update(['status' => 'archived']);
        $this->assertSame('Unavailable item', $this->get('/bag')->inertiaProps('items.0.frame.name'));
        $this->actingAs(User::factory()->create())->get('/checkout')->assertSessionHasErrors('bag');
        $this->put('/bag/'.$alternate->id, ['quantity' => 0])->assertSessionHas('bag', []);
    }

    public function test_verification_is_bound_to_address_and_account_expires_and_cannot_be_replayed(): void
    {
        Notification::fake();
        $user = User::factory()->unverified()->create();
        $this->actingAs($user);
        $send = function () use ($user) {
            $this->post('/account/email/send')->assertSessionHasNoErrors();

            return Notification::sent($user, VerifyAddress::class)->last()->code;
        };
        $url = '/account/email/verify';
        $code = $send();
        $this->assertFalse(VerifyAddress::valid(User::factory()->unverified()->create(), $code));
        $user->email = 'changed@example.test';
        $this->assertFalse(VerifyAddress::valid($user, $code));
        $user->refresh();
        $this->travel(16)->minutes();
        $this->post($url, compact('code'))->assertSessionHasErrors('code');
        $old = $send();
        $code = $send();
        $this->post($url, ['code' => $old])->assertSessionHasErrors('code');
        $this->assertFalse($user->refresh()->hasVerifiedEmail());
        $this->post($url, compact('code'))->assertSessionHasNoErrors();
        $this->assertTrue($user->refresh()->hasVerifiedEmail());
        $this->post($url, compact('code'))->assertSessionHasErrors('code');
    }

    public function test_directory_respects_branch_and_account_even_when_phone_numbers_match(): void
    {
        $owner = User::factory()->create(['role' => 'owner']);
        $this->assertFalse($this->actingAs($owner)->get('/admin')->inertiaProps('workspace.switchable'));
        $phone = '0900000000';
        $buyer = User::factory()->create(['phone' => $phone]);
        $other = User::factory()->create(['phone' => $phone]);
        $this->actingAs($buyer)->put('/bag/'.Frame::firstOrFail()->id, ['quantity' => 1]);
        $this->post('/orders', ['token' => $this->get('/checkout')->inertiaProps('token'), 'name' => 'Tester', 'phone' => $phone, 'branch_id' => 1, 'fulfillment' => 'pickup'])->assertRedirect('/orders');
        $this->get('/admin/customers')->assertForbidden();
        $this->get('/admin/activity')->assertForbidden();
        $this->actingAs($other)->get('/orders')->assertOk();
        $this->assertSame([], $this->get('/orders')->inertiaProps('orders'));
        $this->actingAs($owner)->post('/admin/access/branches', ['branch_id' => 1, 'name' => 'Other shop', 'code' => 'B', 'pickup' => true])->assertSessionHasNoErrors();
        $branch = DB::table('branches')->where('code', 'B')->value('id');
        $this->post('/admin/switch', ['branch_id' => 1])->assertSessionHasNoErrors();
        $results = $this->get('/admin/customers?q=090-000-0000')->assertOk()->inertiaProps('records.data');
        $this->assertSame([$buyer->id], array_column($results, 'id'));
        Activity::record('shop.test', 1, 'Example', ['cost' => 123], ['phone' => $phone]);
        $entry = $this->get('/admin/activity?q=shop.test')->assertOk()->inertiaProps('records.data.0');
        $this->assertSame('Example', $entry['subject']);
        $this->assertArrayNotHasKey('changes', $entry);
        $this->assertArrayNotHasKey('prior', $entry);
        $this->post('/admin/switch', ['branch_id' => $branch])->assertSessionHasNoErrors();
        $this->assertSame([], $this->get('/admin/customers')->inertiaProps('records.data'));
        $this->assertSame([], $this->get('/admin/activity?q=shop.test')->inertiaProps('records.data'));
    }

    public function test_legacy_preferences_do_not_change_interface_or_unicode_names(): void
    {
        $user = User::factory()->create(['name' => 'ሀና']);
        $this->actingAs($user)->withSession(['locale' => 'am', 'language' => 'am'])->withHeader('Accept-Language', 'am')->get('/account?lang=am')
            ->assertOk()->assertSee('lang="en"', false);
        $this->assertSame('en', app()->getLocale());
        $this->assertSame($user->name, $this->get('/account')->inertiaProps('auth.user.name'));
    }
}
