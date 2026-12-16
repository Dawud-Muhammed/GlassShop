<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Branding;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ShopSettingsController extends Controller
{
    public function index(Request $r): Response
    {
        $id = Access::active($r->user());
        abort_unless($id && Access::allows($r->user(), 'settings.view', $id), 403);

        return Inertia::render('ShopSettings', [
            'choices' => Frame::where('active', true)->orderBy('name')->select('id', 'name', 'sku', 'finish')
                ->withExists(['media as model' => fn ($q) => $q->where('kind', 'model')])->get(),
            'collections' => json_decode(DB::table('catalog_fields')->where('key', 'collection')->value('choices'), true),
        ]);
    }

    public function branding(Request $r): RedirectResponse
    {
        $id = Access::requireBranch($r, 'settings.update');
        abort_unless(Access::allows($r->user(), 'settings.view', $id), 403);
        $rules = ['name' => ['required', 'string', 'max:40', 'not_regex:/[\x00-\x1F\x7F]/']];
        foreach (['logo', 'icon'] as $kind) {
            $rules[$kind] = ['bail', 'nullable', 'prohibited_if_accepted:reset_'.$kind, 'file', 'max:2048', 'mimetypes:image/png,image/jpeg,image/webp', 'dimensions:max_width=2048,max_height=2048'];
            $rules['reset_'.$kind] = 'sometimes|boolean';
        }
        $data = $r->validate($rules);
        DB::transaction(function () use ($r, $id, $data) {
            $before = Arr::only(Branding::details(), ['name', 'logoUrl', 'iconUrl']);
            Branding::update($data['name'], $r->file('logo'), $r->boolean('reset_logo'), $r->file('icon'), $r->boolean('reset_icon'));
            Activity::record('settings.update', $id, 'shop', $before, Arr::only(Branding::details(), array_keys($before)));
        });

        return back()->with('success', 'Shop branding updated.');
    }

    public function content(Request $r): RedirectResponse
    {
        $id = Access::requireBranch($r, 'content.manage');
        abort_unless(Access::allows($r->user(), 'settings.view', $id), 403);
        $collections = json_decode(DB::table('catalog_fields')->where('key', 'collection')->value('choices'), true);
        $data = $r->validate([
            'hero' => 'required|array|list|size:3', 'hero.*' => 'required|string|max:18',
            'featured' => 'nullable|array|list|max:24', 'featured.*' => ['integer', 'distinct', Rule::exists('frames', 'id')->where('active', true)],
            'featured_model' => $r->user()->role === 'owner' ? 'nullable|integer' : 'prohibited',
            'collections' => 'nullable|array|list|max:16', 'collections.*' => ['string', 'distinct', Rule::in($collections)],
            'socials' => 'nullable|array|list|max:8', 'socials.*' => 'url:https|max:500',
            'addresses' => 'nullable|string|max:800', 'contacts' => 'nullable|string|max:800', 'hours' => 'nullable|string|max:240',
            'about' => 'nullable|string|max:4000', 'contact' => 'nullable|string|max:4000', 'policies' => 'nullable|string|max:8000',
            'promotion' => 'nullable|string|max:240', 'pickup' => 'nullable|string|max:1500', 'delivery' => 'nullable|string|max:1500',
            'delivery_enabled' => 'required|boolean',
        ]);
        if (isset($data['featured_model']) && ! Frame::whereKey($data['featured_model'])->where('active', true)->whereHas('media', fn ($q) => $q->where('kind', 'model'))->exists()) {
            throw ValidationException::withMessages(['featured_model' => 'Choose a published variant with a 3D model.']);
        }
        DB::transaction(function () use ($id, $r, $data) {
            $before = json_decode(DB::table('shop_settings')->where('id', 1)->lockForUpdate()->value('content'), true);
            $data['featured'] = array_map('intval', $data['featured'] ?? []);
            if (isset($data['featured_model'])) {
                $data['featured_model'] = (int) $data['featured_model'];
            }
            if ($r->user()->role !== 'owner') {
                $data['featured_model'] = $before['featured_model'] ?? null;
            }
            $data['delivery_enabled'] = $r->boolean('delivery_enabled');
            $data = array_filter($data, fn ($item) => $item !== null);
            DB::table('shop_settings')->where('id', 1)->update(['content' => json_encode($data)]);
            Activity::record('content.manage',$id,'shop',$before,$data);
        });

        return back()->with('success','Storefront updated.');
    }
}
