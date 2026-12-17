<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CatalogTest extends TestCase
{
    use RefreshDatabase;

    private int $branch;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->branch = DB::table('branches')->value('id');
        $this->owner = User::factory()->create(['role' => 'owner']);
        $this->actingAs($this->owner);
    }

    private function payload(): array
    {
        $variant = [
            'sku' => 'test-01', 'color' => '#613035', 'finish' => 'Wine', 'lens_width' => 52,
            'lens_height' => 36, 'bridge_width' => 17, 'temple_length' => 131, 'frame_width' => 142,
            'selling_price' => 320025, 'discount_price' => 300052, 'cost' => 245678, 'sun' => false, 'available' => true,
        ];

        return [
            'branch_id' => $this->branch, 'name' => 'Test model', 'slug' => 'test-model', 'description' => 'A test model.',
            'category' => 'Eyeglasses', 'silhouette' => 'round', 'material' => 'Acetate',
            'variants' => [$variant, [...$variant, 'sku' => 'test-02', 'discount_price' => null, 'color' => '#222426', 'finish' => 'Ink']],
        ];
    }

    private function draft(): Product
    {
        $this->post('/admin/catalog', $this->payload())->assertSessionHasNoErrors()->assertRedirect();

        return Product::sole();
    }

    private function publish(Product $p): void
    {
        $this->post('/admin/catalog/'.$p->id.'/status', ['branch_id' => $this->branch, 'status' => 'published'])->assertSessionHasNoErrors();
    }

    public function test_draft_publication_variants_prices_archive_and_permissions(): void
    {
        $product = $this->draft();
        $frame = $product->variants[0];
        $this->assertSame('draft', $product->status);
        $this->assertCount(2, $product->variants);
        $this->assertSame(300052, $frame->price);
        $this->assertSame(320025, $product->variants[1]->price);
        $this->assertSame('52–17–131', $frame->fit);
        $this->assertSame('TEST-01', $frame->sku);
        $this->assertSame([], $this->get('/')->inertiaProps('frames'));
        $this->get('/products/test-model')->assertNotFound();
        $this->get('/admin/catalog/preview/'.$frame->id)->assertOk();
        $this->assertSame(245678, $this->get('/admin/catalog?edit='.$product->id)->inertiaProps('editing.variants.0.cost'));
        $this->publish($product);
        $this->assertTrue($frame->fresh()->active);
        $data = $this->payload();
        foreach ($product->variants as $i => $item) {
            $data['variants'][$i]['id'] = $item->id;
        }
        $data['name'] = 'Edited';
        $this->post('/admin/catalog/'.$product->id, $data)->assertSessionHasNoErrors();
        $this->assertSame('Edited', $frame->fresh()->name);
        $assistant = User::factory()->create(['role' => 'staff']);
        DB::table('branch_roles')->insert(['branch_id' => $this->branch, 'user_id' => $assistant->id, 'role_id' => DB::table('roles')->where('template', 'Sales Assistant')->value('id')]);
        $this->actingAs($assistant);
        $this->assertArrayNotHasKey('cost', $this->get('/admin/catalog?edit='.$product->id)->assertOk()->inertiaProps('editing.variants.0'));
        $this->post('/admin/catalog/'.$product->id, $data)->assertForbidden();
        $this->post('/admin/branding', ['branch_id' => $this->branch, 'name' => 'Unauthorized'])->assertForbidden();
        $this->actingAs(User::factory()->create());
        $this->get('/admin/catalog')->assertForbidden();
        $this->get('/admin/catalog/preview/'.$frame->id)->assertForbidden();
        $this->assertArrayNotHasKey('cost', $this->get('/')->inertiaProps('frames.0'));
        $page = $this->get('/products/test-model?sku=TEST-02')->assertOk();
        $this->assertSame('TEST-02', $page->inertiaProps('frame.sku'));
        $this->assertArrayNotHasKey('cost', $page->inertiaProps('frame'));
        $this->actingAs($this->owner)->post('/admin/catalog/'.$product->id.'/status', ['branch_id' => $this->branch, 'status' => 'archived'])->assertSessionHasNoErrors();
        $this->assertFalse($frame->fresh()->active);
        $this->get('/frames/'.$frame->id)->assertNotFound();
        $this->put('/bag/'.$frame->id, ['quantity' => 1])->assertNotFound();
    }

    public function test_field_choices_and_form_validation_prevent_bad_pricing_and_stock_overrides(): void
    {
        $this->post('/admin/catalog/fields', ['branch_id' => $this->branch, 'label' => 'Hinge', 'choices' => ['Spring', 'Barrel']])->assertSessionHasNoErrors();
        $key = DB::table('catalog_fields')->where('label', 'Hinge')->value('key');
        $data = $this->payload();
        $data['specifications'] = [$key => 'Invalid'];
        $data['variants'][0]['discount_price'] = 320025;
        $data['variants'][0]['frame_width'] = -20;
        $data['variants'][1]['stock'] = 100;
        $this->post('/admin/catalog', $data)->assertSessionHasErrors(['specifications.'.$key, 'variants.0.discount_price', 'variants.0.frame_width', 'variants.1']);
        $this->assertDatabaseCount('products', 0);
        $this->post('/admin/catalog', [...$this->payload(), 'specifications' => [$key => 'Spring']])->assertSessionHasNoErrors();
        $this->assertSame('Spring', Product::sole()->specifications[$key]);
        $this->post('/admin/catalog', [...$this->payload(), 'slug' => 'different'])->assertSessionHasErrors('variants');
        $this->assertDatabaseCount('products', 1);
    }

    public function test_media_is_optimized_private_until_publish_and_requires_embedded_assets(): void
    {
        Storage::fake('local');
        $product = $this->draft();
        $frame = $product->variants[0];
        $url = '/admin/catalog/media/'.$frame->id;
        $data = ['branch_id' => $this->branch, 'previous' => 'none'];
        $photo = ['alt' => 'Wine frame', 'view' => 'front', 'cover' => true, 'file' => UploadedFile::fake()->image('sample.png', 2400, 600)];
        $unsafe = '{"asset":{"version":"2.0"},"meshes":[{}],"buffers":[{"uri":"unbundled.bin"}]}';
        $this->post($url, $data + ['media' => [[...$photo, 'file' => UploadedFile::fake()->createWithContent('frame.gltf', $unsafe)]]])->assertSessionHasErrors('media');
        $model = ['alt' => '3D frame', 'view' => 'detail', 'cover' => false, 'file' => UploadedFile::fake()->createWithContent('frame.gltf', '{"asset":{"version":"2.0"},"meshes":[{"primitives":[]}]}')];
        $this->post($url, $data + ['media' => [$photo, $model]])->assertSessionHasNoErrors();
        $this->assertCount(2, $frame->media);
        $asset = $frame->media[0];
        $this->assertTrue($asset->cover);
        $this->assertSame('model', $frame->media[1]->kind);
        $image = '/catalog-media/'.$asset->asset;
        $this->get($image)->assertOk()->assertHeader('Content-Type', 'image/webp');
        $this->assertSame(1920, getimagesize(Storage::disk('local')->path('catalog/'.$asset->asset))[0]);
        $customer = User::factory()->create();
        $this->actingAs($customer)->get($image)->assertNotFound();
        $this->get($image.'?w=480')->assertNotFound();
        $this->actingAs($this->owner);
        $this->publish($product);
        $this->actingAs($customer)->get($image)->assertOk();
        $this->assertSame([1920, 480], $asset->dimensions);
        $scaled = $this->get($image.'?w=480')->assertOk()->assertHeader('Content-Type', 'image/webp');
        $this->assertSame([480, 120], array_slice(getimagesize($scaled->getFile()->getPathname()), 0, 2));
        $this->actingAs($this->owner);
        $this->post($url, $data)->assertSessionHasErrors('media');
        $data['previous'] = $frame->media->pluck('asset')->join(',');
        unset($photo['file']);
        $this->post($url, $data + ['media' => [['id' => $asset->id, ...$photo, 'alt' => 'Edited']]])->assertSessionHasNoErrors();
        $this->assertSame('Edited', $frame->media()->sole()->alt);
    }

    public function test_accessories_omit_frame_measurements_and_stale_currency_is_rejected(): void
    {
        $field = DB::table('catalog_fields')->where('key', 'category')->sole();
        $this->post('/admin/catalog/fields', ['branch_id' => $this->branch, 'id' => $field->id, 'label' => $field->label, 'choices' => [...json_decode($field->choices, true), 'Accessories']])->assertSessionHasNoErrors();
        $data = [...$this->payload(), 'category' => 'Accessories', 'silhouette' => null, 'prescription' => true];
        unset($data['variants'][0]['lens_width'],$data['variants'][0]['bridge_width'],$data['variants'][0]['temple_length']);
        $this->post('/admin/catalog', $data + ['currency' => 'USD'])->assertSessionHasErrors('currency');
        $this->assertDatabaseCount('products', 0);
        $this->post('/admin/catalog', $data + ['currency' => 'ETB', 'precision' => 2])->assertSessionHasNoErrors();
        $product = Product::sole();
        $this->publish($product);
        $this->assertFalse($product->prescription);
        foreach ($product->variants as $variant) {
            $this->assertSame('', $variant->fit);
            $this->assertNull($variant->lens_width);
            $this->assertNull($variant->bridge_width);
            $this->assertNull($variant->temple_length);
        }
        $this->get('/products/test-model')->assertOk();
    }

    public function test_settings_apply_immediately_and_brand_images_are_guarded(): void
    {
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=');
        $data = ['branch_id' => $this->branch, 'name' => 'Frame & Lens'];
        $this->post('/admin/branding', $data + ['logo' => UploadedFile::fake()->createWithContent('bad.png', '<svg/>')])->assertSessionHasErrors('logo');
        $this->assertSame('GlassShop', $this->get('/')->inertiaProps('shop.name'));
        $this->post('/admin/branding', $data + ['logo' => UploadedFile::fake()->createWithContent('logo.png', $png), 'icon' => UploadedFile::fake()->createWithContent('icon.png', $png)])->assertSessionHasNoErrors();
        $this->post('/admin/settings/content', ['branch_id' => $this->branch, 'hero' => ['Look', 'at', 'this'], 'delivery_enabled' => false, 'about' => 'Our shop'])->assertSessionHasNoErrors();
        $shop = $this->get('/about')->assertSee('<title inertia>About · Frame &amp; Lens</title>', false)->inertiaProps('shop');
        $this->assertFalse($shop['delivery_enabled']);
        $this->assertSame('Our shop', $shop['about']);
        $this->assertSame('Look', $shop['hero'][0]);
        foreach (['logoUrl', 'iconUrl'] as $key) {
            $this->get($shop[$key])->assertOk()->assertContent($png)->assertHeader('Content-Type', 'image/png')->assertHeaderMissing('Set-Cookie');
        }
        $this->post('/admin/branding', $data + ['reset_logo' => true, 'reset_icon' => true])->assertSessionHasNoErrors();
        $this->get($shop['logoUrl'])->assertNotFound();
        $this->get($shop['iconUrl'])->assertNotFound();
    }
}
