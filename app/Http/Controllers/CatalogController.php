<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Models\Product;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Branding;
use App\Shop\Discovery;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class CatalogController extends Controller
{
    private function fields()
    {
        return DB::table('catalog_fields')->orderBy('id')->get()->map(function ($field) {
            $field->choices = json_decode($field->choices, true);

            return $field;
        });
    }

    public function index(Request $r): Response
    {
        $branch = Access::active($r->user());
        abort_unless($branch && Access::allows($r->user(), 'products.view', $branch), 403);
        $can = Access::permissions($r->user(), $branch);
        $r->validate(['q' => 'nullable|string|max:140', 'edit' => 'nullable|integer', 'status' => 'nullable|in:draft,published,archived']);
        $query = Product::withCount('variants')->latest('id');
        if ($q = $r->input('q')) {
            $term = '%'.addcslashes($q, '%_\\').'%';
            $query->where(fn ($b) => $b->whereAny(['name', 'brand', 'manufacturer', 'slug', 'category'], 'ilike', $term)
                ->orWhereHas('variants', fn ($v) => $v->whereAny(['sku', 'barcode'], 'ilike', $term)));
        }
        if ($r->filled('status')) {
            $query->where('status', $r->input('status'));
        }
        $product = null;
        if ($r->filled('edit')) {
            $product = Product::with('variants.media')->findOrFail($r->integer('edit'));
            if (in_array('products.view_cost', $can, true)) {
                $product->variants->makeVisible('cost');
            }
            $levels = in_array('inventory.view', $can, true)
                ? DB::table('stock_levels')->where('branch_id', $branch)->whereIn('frame_id', $product->variants->modelKeys())
                    ->selectRaw('frame_id, physical - reserved - unavailable AS units')->pluck('units', 'frame_id')
                : null;
            foreach ($product->variants as $variant) {
                $variant->makeHidden('stock');
                if ($levels !== null) {
                    $variant->branch_units = $levels[$variant->id] ?? 0;
                }
            }
        }

        return Inertia::render('Catalog', [
            'products' => $query->paginate(18)->appends($r->only('q', 'status')),
            'fields' => $this->fields(),
            'editing' => $product, 'search' => $r->only('q', 'status'),
            'creating' => $r->boolean('new') && in_array('products.create', $can, true),
        ]);
    }

    public function saveField(Request $r): RedirectResponse
    {
        $r->validate(['id' => 'nullable|integer']);
        $field = $r->filled('id') ? DB::table('catalog_fields')->find($r->integer('id')) : null;
        $branch = Access::requireBranch($r, ($field?->key === 'category') ? 'categories.manage' : 'attributes.manage');
        abort_unless(Access::allows($r->user(), 'products.view', $branch), 403);
        $data = $r->validate([
            'label' => ['required', 'string', 'max:50', Rule::unique('catalog_fields')->ignore($field?->id)],
            'choices' => 'present|array|max:300',
            'choices.*' => 'required|string|max:80|distinct:ignore_case',
        ]);
        if ($field && ! str_starts_with($field->key, 'custom_')) {
            $data['label'] = $field->label;
        }
        $key = $field?->key ?? 'custom_'.Str::random(12);
        DB::transaction(function () use ($field, $key, $data, $branch) {
            DB::table('catalog_fields')->updateOrInsert(['key' => $key], ['label' => $data['label'], 'choices' => json_encode(array_values($data['choices']))]);
            Activity::record('catalog.field', $branch, $key, ['choices' => $field ? json_decode($field->choices, true) : []], $data);
        });

        return back()->with('success', 'Catalogue choices updated. Existing specifications stay unchanged.');
    }

    public function save(Request $r, ?Product $product = null): RedirectResponse
    {
        $branch = Access::requireBranch($r, $product ? 'products.update' : 'products.create');
        $can = Access::permissions($r->user(), $branch);
        abort_unless(in_array('products.view', $can, true), 403);
        $fields = $this->fields()->keyBy('key');
        $choice = fn (string $key, bool $required = false) => [$required ? 'required' : 'nullable', 'string', Rule::in($fields[$key]->choices)];
        $custom = $fields->filter(fn ($f) => str_starts_with($f->key, 'custom_'));
        $accessory = in_array(strtolower((string) $r->string('category')), ['accessory', 'accessories'], true);
        $dimension = $accessory ? 'nullable' : 'required';
        $rules = [
            'currency' => 'sometimes|required|string|size:3', 'precision' => 'sometimes|required|integer|between:0,3',
            'name' => 'required|string|max:80', 'slug' => ['required', 'string', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/', 'max:180', Rule::unique('products')->ignore($product?->id)],
            'description' => 'required|string|max:1800', 'brand' => $choice('brand'), 'manufacturer' => 'nullable|string|max:100',
            'category' => $choice('category', true), 'collection' => $choice('collection'), 'silhouette' => $choice('silhouette', ! $accessory), 'material' => $choice('material', true),
            'warranty' => 'nullable|string|max:180', 'uv' => 'nullable|string|max:120', 'prescription' => 'nullable|boolean',
            'specifications' => ['nullable', 'array'],
            'variants' => 'required|array|list|min:1|max:60',
            'variants.*' => 'array:id,sku,barcode,color,finish,size,color_name,lens_type,lens_color,fit_note,frame_width,lens_height,lens_width,bridge_width,temple_length,selling_price,discount_price,cost,available,sun',
            'variants.*.id' => 'nullable|integer|min:1',
            'variants.*.sku' => ['required', 'string', 'max:40', 'distinct:ignore_case', 'regex:/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/'],
            'variants.*.barcode' => 'nullable|string|max:70|distinct:ignore_case',
            'variants.*.color' => 'required|string|regex:/^#[a-fA-F0-9]{6}$/',
            'variants.*.finish' => 'required|string|max:80', 'variants.*.size' => $choice('size'), 'variants.*.color_name' => $choice('color_name'),
            'variants.*.lens_type' => 'nullable|string|max:80', 'variants.*.lens_color' => 'nullable|string|max:80', 'variants.*.fit_note' => 'nullable|string|max:100',
            'variants.*.frame_width' => 'nullable|integer|between:60,220', 'variants.*.lens_height' => 'nullable|integer|between:10,100',
            'variants.*.lens_width' => $dimension.'|integer|between:20,100', 'variants.*.bridge_width' => $dimension.'|integer|between:1,50',
            'variants.*.temple_length' => $dimension.'|integer|between:100,220',
            'variants.*.selling_price' => 'required|integer|between:1,999999999',
            'variants.*.discount_price' => 'nullable|integer|min:1|lt:variants.*.selling_price',
            'variants.*.cost' => in_array('products.view_cost', $can, true) ? 'nullable|integer|between:0,999999999' : 'prohibited',
            'variants.*.available' => 'required|boolean', 'variants.*.sun' => 'required|boolean',
        ];
        foreach ($custom as $key => $field) {
            $rules['specifications.'.$key] = $choice($key);
        }
        $data = $r->validate($rules, ['variants.*.discount_price.lt' => 'The discount price must be below the selling price.']);
        if ($accessory) {
            $data['silhouette'] = 'Accessory';
            $data['prescription'] = false;
            $data['uv'] = null;
            foreach ($data['variants'] as $i => $variant) {
                foreach (['lens_width', 'bridge_width', 'temple_length', 'frame_width', 'lens_height', 'lens_type', 'lens_color', 'fit_note', 'size'] as $key) {
                    $data['variants'][$i][$key] = null;
                }
                $data['variants'][$i]['sun'] = false;
            }
        }
        $data['specifications'] = array_filter(Arr::only($data['specifications'] ?? [], $custom->keys()->all()), fn ($v) => $v !== null);
        try {
            $saved = DB::transaction(function () use ($data, $branch, $product, $can) {
                // Serialize with repricing and alias changes before locking products and SKUs.
                Branding::settings()->lockForUpdate()->firstOrFail(['id']);
                $shop = Branding::details();
                if ((isset($data['currency']) && $data['currency'] !== $shop['currency']) ||
                    (isset($data['precision']) && (int) $data['precision'] !== $shop['precision'])) {
                    throw ValidationException::withMessages(['currency' => 'The selling currency changed. Reload the product and review the new prices.']);
                }
                $record = $product ? Product::lockForUpdate()->findOrFail($product->id) : new Product;
                if ($record->status === 'published') {
                    abort_unless(in_array('products.publish', $can, true), 403);
                }
                $variants = $record->exists ? $record->variants()->lockForUpdate()->get()->keyBy('id') : collect();
                $ids = array_filter(array_column($data['variants'], 'id'), fn ($v) => $v !== null);
                if (count($ids) !== $variants->count() || array_diff($variants->keys()->all(), $ids)) {
                    throw ValidationException::withMessages(['variants' => 'Reload this product and keep all existing variants. Disable retired SKUs.']);
                }
                $before = $record->toArray();
                $record->fill(Arr::except($data, ['variants', 'currency', 'precision']))->save();
                if (isset($before['slug']) && $before['slug'] !== $record->slug) {
                    Discovery::renamed($record->id, $before['slug']);
                }
                Activity::record($product ? 'products.update' : 'products.create', $branch, 'product:'.$record->id, $before, $record->toArray());
                foreach ($data['variants'] as $details) {
                    $variant = isset($details['id']) ? $variants->get($details['id']) : new Frame;
                    $before = $variant->toArray();
                    if (! in_array('products.view_cost', $can, true)) {
                        unset($details['cost']);
                    }
                    $variant->forceFill(Arr::except($details, ['id']));
                    $variant->sku = strtoupper($details['sku']);
                    $variant->product_id = $record->id;
                    $variant->name = $record->name;
                    $variant->material = $record->material;
                    $variant->description = $record->description;
                    $variant->shape = in_array($record->silhouette, ['round', 'square', 'aviator', 'cat-eye'], true) ? $record->silhouette : 'square';
                    $variant->fit = $record->silhouette === 'Accessory' ? '' : implode('–', [$details['lens_width'], $details['bridge_width'], $details['temple_length']]);
                    $variant->active = $record->status === 'published' && $details['available'];
                    $variant->discount_price = $details['discount_price'] ?? null;
                    $variant->price = $variant->discount_price ?? $details['selling_price'];
                    $costChanged = $variant->isDirty('cost');
                    $variant->save();
                    Activity::record('products.variant', $branch, 'frame:'.$variant->id, $before, $variant->toArray() + ['cost_changed' => $costChanged]);
                }

                return $record->id;
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['variants' => 'This SKU, barcode or product slug is already in use.']);
        }

        return redirect('/admin/catalog?edit='.$saved)->with('success', 'Product saved.');
    }

    public function status(Request $r, Product $product): RedirectResponse
    {
        $status = $r->validate(['status' => 'required|in:published,archived,draft'])['status'];
        $branch = Access::requireBranch($r, $status === 'published' ? 'products.publish' : 'products.archive');
        abort_unless(Access::allows($r->user(), 'products.view', $branch), 403);
        DB::transaction(function () use ($product, $status, $branch) {
            $record = Product::lockForUpdate()->findOrFail($product->id);
            $before = $record->status;
            if ($before === $status) {
                return;
            }
            if (($status === 'draft' && $before !== 'archived') || ($status === 'published' && ($before !== 'draft' || ! $record->variants()->where('available', true)->exists()))) {
                throw ValidationException::withMessages(['status' => 'Publish a draft with at least one enabled variant. Restore archived products to draft first.']);
            }
            $record->status = $status;
            $record->save();
            $record->variants()->update(['active' => $status === 'published' ? DB::raw('available') : false]);
            Activity::record('products.'.$status, $branch, 'product:'.$record->id, ['status' => $before], ['status' => $status]);
        });

        return back()->with('success', 'Product status updated.');
    }
}
