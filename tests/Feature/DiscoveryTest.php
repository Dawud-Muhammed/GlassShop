<?php

namespace Tests\Feature;

use App\Models\Frame;
use App\Models\User;
use App\Shop\Discovery;
use App\Shop\Region;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class DiscoveryTest extends TestCase
{
    use RefreshDatabase;

    private Frame $frame;

    private User $owner;

    private int $branch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->seed();
        $this->owner = User::factory()->create(['role' => 'owner']);
        $this->branch = DB::table('branches')->value('id');
        $this->frame = Frame::where('sku', 'LU-001')->firstOrFail();
    }

    public function test_homepage_serves_the_showroom_or_the_published_portrait_in_html_and_social_previews(): void
    {
        $home = $this->get('/')->assertOk()
            ->assertSee('class="campaign campaign--showroom wrap"', false)
            ->assertSee('class="campaign__scene"', false)
            ->assertSee('srcset="/hero/showroom-mobile.webp"', false)
            ->assertSee('src="/hero/showroom.webp"', false)
            ->assertSee('<span>Frames for</span>', false)
            ->assertSee('<span>every mood<i>.</i></span>', false)
            ->assertSee('href="#collection"', false)
            ->assertSee('href="/sizing">Measurements</a>', false)
            ->assertDontSee('href="/#fit"', false)
            ->assertDontSee('id="fit"', false)
            ->assertDontSee('class="campaign__ring"', false);
        $this->assertStringEndsWith('/hero/showroom.webp', $home->inertiaProps('discovery.tags.og:image'));

        $hash = str_repeat('b', 64);
        DB::table('shop_settings')->where('id', 1)->update([
            'content' => json_encode(['hero_hash' => $hash, 'hero' => ['Find', 'your', 'style.']]),
        ]);
        $custom = $this->get('/')->assertOk()
            ->assertSee('src="/shop-hero/'.$hash.'"', false)
            ->assertSee('class="campaign__ring"', false)
            ->assertSee('<span>style<i>.</i></span>', false)
            ->assertDontSee('/hero/showroom', false);
        $this->assertStringEndsWith('/shop-hero/'.$hash, $custom->inertiaProps('discovery.tags.og:image'));
    }

    public function test_server_html_and_schema_track_public_products_and_branch_changes(): void
    {
        $product = $this->frame->product;
        $product->update(['collection' => 'A & B']);
        $path = '/products/'.$product->slug;
        $page = $this->get($path)->assertOk()
            ->assertSee('<h1>'.$product->name.'</h1>', false)
            ->assertSee('rel="canonical" href="'.config('app.url').$path.'"', false)
            ->assertSee('property="og:title"', false)->assertSee('application/ld+json')
            ->assertSee(Region::money($this->frame->price))
            ->assertHeader('X-Robots-Tag', 'noindex, noarchive');
        $this->assertSame($this->frame->sku, $page->inertiaProps('discovery.graph.@graph.1.sku'));
        $this->assertSame('Product', $page->inertiaProps('discovery.graph.@graph.1.@type'));
        $this->assertSame('BreadcrumbList', $page->inertiaProps('discovery.graph.@graph.2.@type'));
        $this->frame->update(['price' => 241098, 'stock' => 0]);
        $refreshed = $this->get($path)->assertOk()->assertSee('2,410.98 ETB');
        $this->assertSame('2410.98', $refreshed->inertiaProps('discovery.graph.@graph.1.offers.price'));
        $this->assertSame('https://schema.org/OutOfStock', $refreshed->inertiaProps('discovery.graph.@graph.1.offers.availability'));
        $this->assertSame(config('app.url').$path, $this->get('/frames/'.$this->frame->id)->inertiaProps('discovery.canonical'));

        foreach (['/', '/frames', '/about', '/contact', '/policies', '/branches', '/sizing', '/services', '/faq'] as $uri) {
            $this->get($uri)->assertOk()->assertSee('<h1', false)->assertSee('application/ld+json')->assertSee('href="/frames"', false);
        }
        $slug = array_key_first($this->get('/collections')->assertOk()->inertiaProps('guide.collections'));
        $this->get('/collections/'.$slug)->assertOk()->assertSee('<h1>A &amp; B</h1>', false);
        $this->get('/frames?page=2000')->assertNotFound();
        DB::table('branches')->where('id', $this->branch)->update(['address' => 'Updated example address']);
        $branch = $this->get('/branches/'.$this->branch)->assertOk()->assertSee('Updated example address');
        $this->assertSame('Updated example address', $branch->inertiaProps('discovery.graph.@graph.1.address'));
        $this->get('/?q=LU-001&shape=square&sort=asc')->assertOk()->assertSee('href="/products/'.$product->slug.'?sku=LU-001"', false)
            ->assertDontSee('href="/products/saba-lu-002', false);
        $this->get('/?q=private-query')->assertSee('No matching frames.')->assertHeader('X-Robots-Tag', 'noindex, noarchive')->assertSee('content="noindex, follow"', false);
        foreach (['/bag', '/login', '/staff/login', '/saved'] as $private) {
            $this->get($private)->assertOk()->assertHeader('X-Robots-Tag', 'noindex, noarchive')
                ->assertDontSee('application/ld+json')->assertDontSee('property="og:', false)->assertDontSee('rel="canonical"', false);
        }
    }

    public function test_isolated_drafts_publication_stale_changes_and_sitemap_preview(): void
    {
        $id = 'product-'.$this->frame->product_id;
        $path = '/products/'.$this->frame->product->slug;
        $this->actingAs(User::factory()->create())->get('/admin/discovery')->assertForbidden();
        $this->get('/admin/discovery/sitemap')->assertForbidden();
        $editor = $this->actingAs($this->owner)->get('/admin/discovery')->assertOk();
        $payload = [
            'action' => 'draft', 'reason' => 'Review a new title', 'branch_id' => $this->branch, 'revision' => 0,
            'overrides' => [$id => ['title' => 'A deliberate title', 'description' => 'Exact approved description'], 'contact' => ['hidden' => true]],
            'search' => true, 'training' => true, 'analytics' => 'G-ABCDEF1234',
            'redirects' => [['from' => '/last-season', 'target' => $id]],
        ] + $editor->inertiaProps('settings');
        $this->post('/admin/discovery', $payload)->assertSessionHasNoErrors();
        $this->get($path)->assertDontSee('A deliberate title')->assertDontSee('G-ABCDEF1234');
        $this->post('/admin/discovery', $payload)->assertSessionHasErrors('revision');
        $payload['action'] = 'publish';
        $payload['revision'] = 1;
        $this->post('/admin/discovery', $payload)->assertSessionHasNoErrors();
        $this->get($path)->assertSee('<title inertia>A deliberate title</title>', false)
            ->assertSee('Exact approved description')->assertDontSee('G-ABCDEF1234');
        $this->get('/last-season')->assertStatus(301)->assertRedirect($path);
        $this->get('/robots.txt')->assertOk()->assertSee('GPTBot')->assertDontSee('Allow: /');
        $this->get('/sitemap.xml')->assertOk()->assertDontSee('<loc>', false);
        $this->get('/admin/discovery/sitemap')->assertOk()->assertSee($path)->assertDontSee('/contact')
            ->assertDontSee('/admin')->assertDontSee('/bag')->assertDontSee('/orders');
        $this->assertDatabaseHas('audits', ['action' => 'seo.publish', 'actor_id' => $this->owner->id, 'branch_id' => $this->branch]);
        $payload['revision'] = 2;
        $this->post('/admin/discovery', [...$payload, 'analytics' => '<script>'])->assertSessionHasErrors('analytics');
        $this->post('/admin/discovery', [...$payload, 'redirects' => [['from' => $path, 'target' => $id]]])->assertSessionHasErrors('redirects');
        $this->post('/admin/discovery', [...$payload, 'redirects' => [['from' => '//other.invalid', 'target' => $id]]])->assertSessionHasErrors('redirects.0.from');
        foreach (['/staff', '/account', '/login', '/bag', '/orders', '/admin', '/checkout', '/saved', '/reset-password'] as $source) {
            $this->post('/admin/discovery', [...$payload, 'redirects' => [['from' => $source, 'target' => $id]]])->assertSessionHasErrors('redirects');
        }
        $this->post('/admin/discovery', [...$payload, 'branch_id' => 999999])->assertForbidden();

        // Simulate a configured production origin in memory. No external requests are made.
        config(['app.url' => 'https://optical.example.org']);
        DB::table('shop_settings')->where('id', 1)->update(['content->public_url' => 'https://optical.example.org']);
        $this->app['env'] = 'production';
        try {
            $this->get('/robots.txt')->assertOk()->assertSee("User-agent: GPTBot\nAllow: /", false);
            $this->get('/sitemap.xml')->assertOk()->assertSee('https://optical.example.org'.$path)->assertDontSee('/contact');
            $this->get('https://optical.example.org'.$path)->assertOk()->assertSee('content="index, follow"', false);
            $product = $this->frame->product;
            $product->status = 'archived';
            $product->save();
            $this->get($path)->assertNotFound();
            $this->get('/sitemap.xml')->assertDontSee($path);
            $this->get('/last-season')->assertNotFound();
        } finally {
            $this->app['env'] = 'testing';
        }
    }

    public function test_permanent_aliases_resolve_the_current_published_product_without_redirect_chains(): void
    {
        $model = $this->frame->product;
        $original = $model->slug;
        foreach (['one-revision', 'two-revisions'] as $slug) {
            DB::transaction(function () use ($model, $slug) {
                $previous = $model->slug;
                $model->update(['slug' => $slug]);
                Discovery::renamed($model->id, $previous);
            });
        }
        $this->get('/products/'.$original)->assertStatus(301)->assertRedirect('/products/two-revisions');
        $this->get('/products/one-revision?sku=LU-001')->assertStatus(301)->assertRedirect('/products/two-revisions?sku=LU-001');
        $this->get('/products/two-revisions')->assertOk();
        $this->get('/products/unknown')->assertNotFound();
    }

    public function test_pending_setup_is_private_and_branch_permissions_control_edits(): void
    {
        DB::table('shop_settings')->where('id', 1)->update(['content->onboarding' => 2]);
        foreach (['/frames', '/sitemap.xml', '/collections', '/faq', '/products/'.$this->frame->product->slug] as $path) {
            $this->get($path)->assertStatus(503)->assertDontSee($this->frame->name)->assertDontSee('application/ld+json');
        }
        $this->get('/robots.txt')->assertOk()->assertDontSee('Allow: /');
        $this->get('/staff/login')->assertOk()->assertDontSee('GlassShop');
        $this->actingAs($this->owner)->get('/')->assertOk()->assertDontSee('application/ld+json');
        DB::table('shop_settings')->where('id', 1)->update(['content' => '{}']);
        $role = DB::table('roles')->insertGetId(['name' => 'Discovery editor']);
        $staff = User::factory()->create(['role' => 'staff']);
        DB::table('branch_roles')->insert(['user_id' => $staff->id, 'branch_id' => $this->branch, 'role_id' => $role]);
        $this->actingAs($staff)->get('/admin/discovery')->assertForbidden();
        $grant = fn (string $permission) => DB::table('role_permissions')->insert(['role_id' => $role, 'permission' => $permission]);
        $grant('seo.view');
        $settings = $this->get('/admin/discovery')->assertOk()->inertiaProps('settings');
        $this->assertArrayNotHasKey('analytics', $settings);
        $draft = ['action' => 'draft', 'revision' => 0, 'reason' => 'Review', 'branch_id' => $this->branch] + $settings;
        $this->post('/admin/discovery', $draft)->assertForbidden();
        $grant('seo.manage');
        $this->post('/admin/discovery', [...$draft, 'analytics' => 'G-1234567890'])->assertSessionHasErrors('analytics');
        $this->post('/admin/discovery', $draft)->assertSessionHasNoErrors();
        $this->post('/admin/discovery', [...$draft, 'action' => 'publish', 'revision' => 1])->assertForbidden();
        $grant('seo.publish');
        $this->post('/admin/discovery', [...$draft, 'action' => 'publish', 'revision' => 1])->assertSessionHasNoErrors();
    }

    public function test_product_groups_preserve_precise_currency_and_pagination_has_stable_links(): void
    {
        $next = $this->frame->replicate();
        $next->sku = 'TANA-ALT';
        $next->color_name = 'Blue';
        $next->price = 123111;
        $next->save();
        DB::table('shop_settings')->where('id', 1)->update(['content' => json_encode(['currency' => 'BHD', 'precision' => 3])]);
        $path = '/products/'.$this->frame->product->slug;
        $page = $this->get($path.'?sku=TANA-ALT')->assertOk()->assertSee('123.111 BHD');
        $this->assertSame('ProductGroup', $page->inertiaProps('discovery.graph.@graph.1.@type'));
        $this->assertSame('123.111', $page->inertiaProps('discovery.graph.@graph.1.hasVariant.1.offers.price'));
        $this->assertSame('BHD', $page->inertiaProps('discovery.graph.@graph.1.hasVariant.1.offers.priceCurrency'));
        $next->active = false;
        $next->save();
        $this->get($path)->assertDontSee('TANA-ALT');
        $extra = $this->frame->replicate();
        $extra->product_id = null;
        $extra->name = 'One more model';
        $extra->sku = 'ADDITIONAL';
        $extra->save();
        $this->get('/frames')->assertOk()->assertSee('rel="next"', false)->assertSee('href="/frames?page=2"', false);
        $this->get('/frames?page=2')->assertOk()->assertSee('rel="prev"', false)->assertSee('One more model')
            ->assertSee('rel="canonical" href="'.config('app.url').'/frames?page=2"', false);
        $this->actingAs($this->owner)->get('/admin/discovery/sitemap')->assertOk()->assertSee('/frames?page=2');
    }

    public function test_history_is_branch_authorized_and_restore_preserves_current_identifiers(): void
    {
        $settings = $this->actingAs($this->owner)->get('/admin/discovery')->inertiaProps('settings');
        $first = [
            'branch_id' => $this->branch, 'revision' => 0, 'action' => 'publish', 'reason' => 'Set a title',
            'suffix' => 'Earlier title', 'analytics' => 'G-EXAMPLE123', 'googleVerification' => 'EXAMPLE--OLD',
        ] + $settings;
        $this->post('/admin/discovery', $first)->assertSessionHasNoErrors();
        $this->post('/admin/discovery', [
            ...$first, 'revision' => 1, 'suffix' => 'Active title', 'analytics' => 'G-NEWDATA999', 'googleVerification' => null,
        ])->assertSessionHasNoErrors();
        $history = $this->get('/admin/discovery')->inertiaProps('history');
        $this->assertTrue($history[1]['restorable']);
        $this->assertFalse($history[0]['restorable']);
        $payload = ['branch_id' => $this->branch, 'revision' => 2, 'reason' => 'Review prior copy', 'action' => 'restore', 'target' => 1];
        $route = '/admin/discovery/history';
        $staff = User::factory()->create(['role' => 'staff']);
        $role = DB::table('roles')->insertGetId(['name' => 'Publisher']);
        DB::table('branch_roles')->insert(['role_id' => $role, 'user_id' => $staff->id, 'branch_id' => $this->branch]);
        foreach (['seo.view', 'seo.manage', 'seo.publish', 'audit.view', 'settings.restore'] as $permission) {
            DB::table('role_permissions')->insert(['role_id' => $role, 'permission' => $permission]);
        }
        $this->actingAs($staff)->post($route, $payload)->assertForbidden();
        $this->actingAs($this->owner)->post($route, [...$payload, 'revision' => 0])->assertSessionHasErrors('revision');
        $this->post($route, [...$payload, 'branch_id' => 9999])->assertForbidden();
        $this->post($route, $payload)->assertSessionHasNoErrors();
        $this->get('/about')->assertSee('Active title')->assertDontSee('Earlier title');
        $draft = $this->get('/admin/discovery')->inertiaProps('settings');
        $this->assertSame('Earlier title', $draft['suffix']);
        $this->assertNull($draft['googleVerification']);
        $this->assertSame('G-NEWDATA999', $draft['analytics']);
        $this->post($route, [...$payload, 'revision' => 3])->assertSessionHasErrors('target');
        $this->post('/admin/discovery', $draft + ['revision' => 3, 'action' => 'publish', 'reason' => 'Approve', 'branch_id' => $this->branch])->assertSessionHasNoErrors();
        $this->get('/about')->assertSee('Earlier title');
        $this->assertDatabaseHas('audits', ['action' => 'seo.restore', 'actor_id' => $this->owner->id]);
        $this->assertSame(3, DB::table('audits')->where('action', 'seo.publish')->count());
    }
}
