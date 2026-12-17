<?php

namespace App\Http\Controllers;

use App\Models\Frame;
use App\Models\User;
use App\Shop\Access;
use App\Shop\Branding;
use App\Shop\CurrencyCutover;
use App\Shop\SettingRevisions;
use App\Shop\SettingValues;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as ImageResponse;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class ShopSettingsController extends Controller
{
    private function setupWarnings(): array
    {
        $locations = DB::table('branches')->where('active', true)->where('pickup', true)->orderBy('name')->get(['id', 'name', 'address', 'hours', 'manager_id']);
        if ($locations->isEmpty()) {
            return ['Enable pickup at an active branch in Team & branches. Customers cannot check out without a fulfillment location.'];
        }
        $methods = DB::table('payment_methods')->where('active', true)->pluck('branch_id');
        $warnings = [];
        foreach ($locations as $location) {
            if (! $location->address || ! $location->hours || ! $location->manager_id) {
                $warnings[] = 'Review the address, hours and manager for '.$location->name.' in Team & branches.';
            }
            if (! $methods->contains($location->id)) {
                $warnings[] = 'Select '.$location->name.' and add a destination in Payment methods. Customers cannot pay accepted orders there yet.';
            }
        }

        return $warnings;
    }

    public function index(Request $r): Response
    {
        $id = Access::active($r->user());
        abort_unless($id && Access::allows($r->user(), 'settings.view', $id), 403);
        $owner = $r->user()->role === 'owner';
        $settings = new SettingRevisions(Branding::settings()->firstOrFail());
        $r->session()->put('settings_seen', $settings->version());
        $keys = SettingRevisions::permitted($r, $id);
        $history = Access::allows($r->user(), 'audit.view', $id);
        $branch = Access::allows($r->user(), 'settings.branch', $id);

        return Inertia::render('ShopSettings', [
            'choices' => Frame::where('active', true)->orderBy('name')->select('id', 'name', 'sku', 'finish')
                ->withExists(['media as model' => fn ($q) => $q->where('kind', 'model')])->get(),
            'collections' => json_decode(DB::table('catalog_fields')->where('key', 'collection')->value('choices') ?? '[]', true),
            'version' => $settings->version(), 'step' => $owner ? $settings->setupStep() : null, 'keys' => $keys,
            'central' => $keys ? $settings->editor('business', $owner && $history, $keys) : null,
            'branch' => $branch ? $settings->editor((string) $id, $history, Branding::OVERRIDES) : null,
            'overrideKeys' => Branding::OVERRIDES,
            'setupWarnings' => $owner && $settings->setupStep() ? $this->setupWarnings() : [],
            'publishFinance' => in_array('tax_bps', $keys, true) && SettingRevisions::financeAuthority($r, true),
            'cutover' => $owner ? CurrencyCutover::review() : null,
            'recipients' => $owner ? User::whereIn('role', ['owner', 'staff'])->whereNull('suspended_at')->orderBy('name')->get(['id', 'name']) : [],
            'environment' => $owner ? ['url' => rtrim(config('app.url'), '/'), 'mailer' => config('mail.default')] : null,
        ]);
    }

    private function imageRules(bool $hero = false): array
    {
        $rules = [];
        foreach ($hero ? ['logo', 'icon', 'hero'] : ['logo', 'icon'] as $kind) {
            $rules[$kind] = ['bail', 'nullable', 'prohibited_if_accepted:reset_'.$kind, 'file', 'max:2048', 'mimetypes:image/png,image/jpeg,image/webp', 'dimensions:max_width=2048,max_height=2048'];
            $rules['reset_'.$kind] = 'sometimes|boolean';
        }

        return $rules;
    }

    private function change(Request $r, int $id, string $scope, string $action, array $values, string $reason, bool $legacy = false): RedirectResponse
    {
        DB::transaction(function () use ($r, $id, $scope, $action, $values, $reason, $legacy) {
            $settings = new SettingRevisions(Branding::settings()->lockForUpdate()->firstOrFail());
            $seen = $legacy && ! $r->header('X-Inertia') ? $r->session()->get('settings_seen', 0) : -1;
            $settings->checkVersion($r->integer('version', $seen));
            $settings->change($r, $id, $scope, $action, $values, $reason, $legacy);
            $r->session()->put('settings_seen', $settings->version());
        });

        return back()->with('success', match ($action) {
            'draft' => 'Private draft saved.', 'discard' => 'Draft discarded.', 'restore' => 'Version restored as a new publication.',
            default => 'Storefront updated.',
        });
    }

    /** Backward-compatible submissions from older versions of the desk. */
    public function branding(Request $r): RedirectResponse
    {
        $id = Access::requireBranch($r, 'settings.update');
        abort_unless($r->user()->role === 'owner', 403);
        $r->validate($this->imageRules() + ['name' => 'required|string|max:40', 'hero' => 'prohibited', 'reset_hero' => 'prohibited', 'version' => 'sometimes|integer|min:0']);

        return $this->change($r, $id, 'business', 'publish', $r->only('name'), 'Brand identity update', true);
    }

    public function content(Request $r): RedirectResponse
    {
        $id = Access::requireBranch($r, 'content.manage');
        $r->validate([...SettingValues::HERO_RULES, 'delivery_enabled' => 'required|boolean',
            'version' => 'sometimes|integer|min:0', 'logo' => 'prohibited', 'icon' => 'prohibited', 'reset_logo' => 'prohibited', 'reset_icon' => 'prohibited', 'reset_hero' => 'prohibited']);
        $values = $r->only(array_keys(Branding::CONTENT));
        if (! Access::allows($r->user(), 'settings.update', $id)) {
            unset($values['delivery_enabled']);
        }

        return $this->change($r, $id, 'business', 'publish', $values, 'Storefront content update', true);
    }

    public function revision(Request $r): RedirectResponse
    {
        $id = Access::requireBranch($r, 'settings.view');
        // File uploads use multipart encoding, which otherwise drops empty arrays.
        foreach (['settings_json' => 'values', 'cutover_json' => 'cutover'] as $field => $key) {
            if ($r->has($field)) {
                $r->validate([$field => 'string|json|max:2000000']);
                $r->merge([$key => json_decode($r->input($field), true)]);
            }
        }
        $input = $r->validate([
            'scope' => 'required|in:business,branch', 'operation' => 'required|in:draft,publish,discard,restore',
            'version' => 'required|integer|min:0', 'values' => 'nullable|array', 'reason' => 'required|string|max:200',
            'restore' => 'required_if:operation,restore|integer|min:0', 'cutover' => 'nullable|array',
        ] + $this->imageRules(true));
        $scope = $input['scope'] === 'business' ? 'business' : (string) $id;
        if ($scope !== 'business' || $r->user()->role !== 'owner') {
            foreach (['logo', 'hero', 'icon'] as $image) {
                abort_if($r->hasFile($image) || $r->boolean('reset_'.$image), 403);
            }
        }

        return $this->change($r, $id, $scope, $input['operation'], $input['values'] ?? [], $input['reason']);
    }

    public function setup(Request $r): RedirectResponse
    {
        $id = Access::requireBranch($r, 'settings.publish');
        abort_unless($r->user()->role === 'owner', 403);
        $r->validate(['step' => 'required|integer|between:1,8', 'version' => 'required|integer|min:0', 'confirmed' => 'accepted_if:step,8']);
        DB::transaction(function () use ($r, $id) {
            $settings = new SettingRevisions(Branding::settings()->lockForUpdate()->firstOrFail());
            $settings->checkVersion($r->integer('version'));
            $settings->setup($id, $r->integer('step'));
        });

        return back()->with('success', $r->integer('step') === 8 ? 'Setup complete.' : 'Setup progress saved.');
    }

    private function image(array $data, bool $private = true): ImageResponse
    {
        return response($data['bytes'], 200, [
            'Content-Type' => $data['mime'], 'X-Content-Type-Options' => 'nosniff', 'X-Robots-Tag' => $private ? 'noindex, nofollow' : 'noindex',
            'Cache-Control' => $private ? 'private, no-store' : 'public, max-age=31536000, immutable',
        ]);
    }

    public function hero(string $hash): ImageResponse
    {
        abort_unless(Branding::settings()->whereNull('content->onboarding')->where('content->hero_hash', $hash)->exists(), 404);

        return $this->image(Branding::archived($hash), false);
    }

    public function historicalLogo(Request $r, string $hash): ImageResponse
    {
        $user = $r->user();
        $orders = DB::table('orders')->where('terms->logoUrl', '/shop-logo/'.$hash);
        if ($user->role === 'customer') {
            abort_unless($orders->where('user_id', $user->id)->exists(), 403);
        } elseif ($user->role !== 'owner') {
            $branch = Access::active($user);
            abort_unless($branch && Access::allows($user, 'orders.view', $branch) && $orders->where('branch_id', $branch)->exists(), 403);
        }
        if (Branding::settings()->where('logo_hash', $hash)->exists()) {
            return $this->image(Branding::logo($hash));
        }

        return $this->image(Branding::archived($hash));
    }

    public function previewImage(Request $r, string $type, string $hash): ImageResponse
    {
        $branch = Access::active($r->user());
        abort_unless($branch && Access::allows($r->user(), 'settings.view', $branch), 403);
        $key = substr($type, 5).'_hash';
        $row = Branding::settings()->firstOrFail();
        $content = json_decode($row->content, true);
        $published = ($row->{$key} ?? $content[$key] ?? null) === $hash;
        $draft = ($content['drafts']['business'][$key] ?? null) === $hash;
        abort_unless($published || ($draft && $r->user()->role === 'owner'), 404);
        if ($published && $type !== 'shop-hero') {
            $kind = substr($type, 5);

            return $this->image(['bytes' => base64_decode($row->{$kind.'_base64'}), 'mime' => $row->{$kind.'_mime'}]);
        }

        return $this->image(Branding::archived($hash));
    }
}
