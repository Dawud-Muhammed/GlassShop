<?php

namespace App\Http\Controllers;

use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Branding;
use App\Shop\Discovery;
use App\Shop\PublicPages;
use App\Shop\PublicSchema;
use App\Shop\Region;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class DiscoveryController extends Controller
{
    private const IDS = ['googleVerification', 'bingVerification', 'analytics'];

    private const RESTORE = ['seo.view', 'seo.manage', 'seo.publish', 'analytics.manage', 'audit.view', 'settings.restore'];

    public function index(Request $request): Response
    {
        $user = $request->user();
        $branch = Access::active($user);
        abort_unless($branch && Access::allows($user, 'seo.view', $branch), 403);
        $permissions = Access::permissions($user, $branch);
        $can = fn (string $key) => in_array($key, $permissions, true);
        $shop = Branding::details();
        $state = Discovery::read();
        $published = Discovery::config($state['published']);
        $settings = Discovery::config($state['draft'] ?? $published);
        $directory = PublicPages::directory($shop, true);
        $pages = $issues = $seen = [];
        $publicSchema = new PublicSchema($shop, Discovery::base($shop));
        $stock = DB::table('stock_levels as s')->join('branches as b', 'b.id', 's.branch_id')
            ->where('b.active', true)->where('b.pickup', true)->groupBy('frame_id')
            ->selectRaw('frame_id, sum(available) as available')->pluck('available', 'frame_id');
        foreach ($directory as $id => $page) {
            $model = $page['model'] ?? null;
            $photo = $model ? PublicSchema::photo($model->variants->first()) : null;
            $snippet = Discovery::snippet($shop, $published, $page, $photo);
            $report = function (string $problem, ?string $href = null) use (&$issues, $id, $page) {
                $issues[] = ['id' => $id, 'label' => $page['heading'], 'problem' => $problem, 'href' => $href];
            };
            foreach (['title', 'description', 'canonical'] as $field) {
                $value = mb_strtolower(trim($snippet[$field]));
                if ($value === '') {
                    $report("Missing $field");
                }
                if (isset($seen[$field][$value])) {
                    $report("Duplicate $field with ".$seen[$field][$value]);
                }
                $seen[$field][$value] = $page['path'];
            }
            if (! filter_var($snippet['canonical'], FILTER_VALIDATE_URL) || parse_url($snippet['canonical'], PHP_URL_PATH) !== $page['path']) {
                $report('Check the canonical domain and path.', $can('settings.view') ? '/admin/settings' : null);
            }

            $edit = null;
            if ($model) {
                $edit = $can('products.view') && $can('products.update') ? '/admin/catalog?edit='.$model->id : null;
                $graph = $publicSchema->product($model, $model->variants);
                $products = collect($graph['hasVariant'] ?? [$graph])->keyBy('sku');
                foreach ($model->variants as $f) {
                    $offer = $products[$f->sku]['offers'] ?? [];
                    $status = 'https://schema.org/'.($f->stock > 0 ? 'InStock' : 'OutOfStock');
                    if (($offer['price'] ?? null) !== Region::decimal($f->price, $shop) || ($offer['priceCurrency'] ?? null) !== $shop['currency']
                        || ($offer['availability'] ?? null) !== $status || $f->price !== ($f->discount_price ?? $f->selling_price)
                        || (int) ($stock[$f->id] ?? 0) !== $f->stock) {
                        $report("$f->sku · Check offer price and branch availability against the catalogue and stock ledger.", $edit);
                    }
                    if (! $f->material || ! $f->finish || (! preg_match('/^accessor(y|ies)$/i', $model->category ?? '') && (! $f->lens_width || ! $f->bridge_width || ! $f->temple_length || ! $f->frame_width))) {
                        $report("$f->sku · Complete verified measurements and specifications.", $edit);
                    }
                    if ($f->media->where('kind', 'photo')->isEmpty()) {
                        $report("$f->sku · Add a product photograph.", $edit);
                    }
                    foreach ($f->media as $asset) {
                        if (! trim($asset->alt)) {
                            $report("$f->sku · Add alternative text to the $asset->view view.", $edit);
                        }
                        if (! Storage::disk('local')->exists('catalog/'.$asset->asset)) {
                            $report("$f->sku · Replace missing $asset->view media.", $edit);
                        }
                    }
                }
            } elseif (str_starts_with($id, 'branch-')) {
                if ($id === 'branch-'.$branch && $can('branches.view') && $can('branches.update')) {
                    $edit = '/admin/access';
                }
            } elseif ($can('settings.view')) {
                $edit = '/admin/settings';
            }
            $pages[$id] = $snippet + Arr::only($page, ['id', 'path', 'heading']) + ['edit' => $edit];
        }

        $aliases = collect($published['redirects'])->pluck('target', 'from')->all() + $state['aliases'];
        $paths = array_column($pages, 'path');
        foreach ($aliases as $source => $target) {
            $path = $pages[$target]['path'] ?? null;
            if (! $path || isset($aliases[$path]) || in_array($source, $paths, true)) {
                $issues[] = ['id' => 'home', 'label' => $source, 'problem' => ! $path ? 'Redirect target is no longer published.' : 'Check redirect loop or overlap with a live page.', 'href' => '#redirects'];
            }
        }
        if (! $can('analytics.manage')) {
            $settings = Arr::except($settings, self::IDS);
            $published = Arr::except($published, self::IDS);
        }
        $restore = ! array_diff(self::RESTORE, $permissions);
        $history = ! $can('audit.view') ? [] : DB::table('audits as a')->leftJoin('users as u', 'u.id', 'a.actor_id')
            ->whereIn('a.action', ['seo.publish', 'seo.draft', 'seo.restore', 'seo.discard'])->where('a.branch_id', $branch)
            ->latest('a.id')->limit(30)->get(['a.id', 'a.created_at', 'a.action', 'u.name', 'a.changes'])
            ->map(function ($row) use ($shop, $state, $branch, $restore) {
                $changes = json_decode($row->changes, true);
                $revision = $changes['revision'] ?? null;

                return [
                    'id' => $row->id, 'at' => Region::stamp($row->created_at, $shop), 'action' => $row->action,
                    'name' => $row->name, 'reason' => $changes['reason'] ?? null, 'revision' => $revision,
                    'restorable' => $restore && $row->action === 'seo.publish'
                        && ($state['history'][$revision]['branch'] ?? null) === $branch
                        && ($state['published_revision'] ?? null) !== $revision,
                ];
            });

        return Inertia::render('Discovery', [
            'pages' => array_values($pages), 'settings' => $settings, 'published' => $published, 'issues' => $issues, 'history' => $history,
            'restore' => $restore, 'aliases' => $state['aliases'], 'revision' => $state['revision'], 'draft' => isset($state['draft']),
            'live' => Discovery::live($shop), 'origin' => Discovery::base($shop),
        ]);
    }

    public function history(Request $request): RedirectResponse
    {
        $branch = Access::requireBranch($request, 'settings.restore');
        abort_unless(! array_diff(self::RESTORE, Access::permissions($request->user(), $branch)), 403);
        $data = $request->validate([
            'revision' => 'required|integer|min:0', 'reason' => 'required|string|max:240',
            'action' => 'required|in:restore,discard', 'target' => 'required_if:action,restore|nullable|integer|min:1',
        ]);

        DB::transaction(function () use ($branch, $data) {
            $state = Discovery::read(true);
            if ($state['revision'] !== (int) $data['revision']) {
                throw ValidationException::withMessages(['revision' => 'The discovery settings changed. Reload the latest revision before continuing.']);
            }
            $target = null;
            if ($data['action'] === 'discard') {
                abort_unless(isset($state['draft']), 409);
                unset($state['draft']);
            } else {
                $target = (int) $data['target'];
                $source = $state['history'][$target] ?? null;
                abort_unless($source && $source['branch'] === $branch && $target !== ($state['published_revision'] ?? null), 404);
                if (isset($state['draft'])) {
                    throw ValidationException::withMessages(['target' => 'Publish or discard the existing draft first.']);
                }
                // Restore copy and crawler preferences, never prior service credentials or access.
                $state['draft'] = Arr::except($source['settings'], self::IDS)
                    + Arr::only(Discovery::config($state['published']), self::IDS);
            }
            Discovery::write($state);
            Activity::record('seo.'.$data['action'], $branch, 'shop', ['revision' => $data['revision']], [
                'revision' => $state['revision'] + 1, 'reason' => $data['reason'], 'source' => $target,
            ]);
        });

        return back()->with('success', $data['action'] === 'restore' ? 'Revision restored to a private draft. Review it before publishing.' : 'Discovery draft discarded.');
    }

    public function save(Request $request): RedirectResponse
    {
        $branch = Access::requireBranch($request, 'seo.manage');
        $user = $request->user();
        abort_unless(Access::allows($user, 'seo.view', $branch), 403);
        $analytics = Access::allows($user, 'analytics.manage', $branch);
        $data = $request->validate([
            'revision' => 'required|integer|min:0', 'action' => 'required|in:publish,draft', 'reason' => 'required|string|max:240',
            'suffix' => 'nullable|string|max:80', 'description' => 'nullable|string|max:240',
            'search' => 'required|boolean', 'google' => 'required|boolean', 'bing' => 'required|boolean', 'openai' => 'required|boolean', 'training' => 'required|boolean',
            'googleVerification' => $analytics ? 'nullable|string|regex:/^[a-zA-Z0-9_-]{10,128}$/' : 'prohibited',
            'bingVerification' => $analytics ? 'nullable|string|regex:/^[a-fA-F0-9]{32}$/' : 'prohibited',
            'analytics' => $analytics ? 'nullable|string|regex:/^G-[A-Z0-9]{6,16}$/' : 'prohibited',
            'faq' => 'required|array|list|min:1|max:60', 'faq.*' => 'array:question,answer',
            'faq.*.question' => 'required|string|max:180|distinct:ignore_case', 'faq.*.answer' => 'required|string|max:2000',
            'overrides' => 'present|array|max:10000', 'overrides.*' => 'array:title,description,hidden',
            'overrides.*.title' => 'nullable|string|max:120', 'overrides.*.description' => 'nullable|string|max:240', 'overrides.*.hidden' => 'sometimes|boolean',
            'redirects' => 'present|array|list|max:500', 'redirects.*' => 'array:from,target',
            'redirects.*.from' => ['required', 'string', 'max:255', 'distinct', 'regex:~^/(?:products/|collections/)?[a-z0-9][a-z0-9-]*$~'],
            'redirects.*.target' => 'required|string|max:200',
        ]);
        $publish = $data['action'] === 'publish';
        abort_unless(! $publish || Access::allows($user, 'seo.publish', $branch), 403);
        DB::transaction(function () use ($data, $publish, $branch, $analytics) {
            $state = Discovery::read(true);
            if ($state['revision'] !== (int) $data['revision']) {
                throw ValidationException::withMessages(['revision' => 'Another editor saved changes. Keep your text and compare the latest revision in a new tab before resubmitting.']);
            }
            $pages = PublicPages::directory(Branding::details());
            $paths = array_column($pages, 'path');
            $saved = Discovery::config($state['published']);
            $previous = Discovery::config($state['draft'] ?? $saved);
            $next = Arr::only($data, array_keys($saved));
            if (! $analytics) {
                abort_if($publish && Arr::only($saved, self::IDS) !== Arr::only($previous, self::IDS), 403);
                $next = Arr::except($next, self::IDS) + Arr::only($previous, self::IDS);
            }
            foreach (['search', 'google', 'bing', 'openai', 'training'] as $key) {
                $next[$key] = (bool) $next[$key];
            }
            foreach ($next['overrides'] as $id => $snippet) {
                if (! isset($pages[$id]) && ! isset($previous['overrides'][$id])) {
                    throw ValidationException::withMessages(['overrides' => 'Choose a published page or product.']);
                }
            }
            foreach ($next['redirects'] as $row) {
                if (! isset($pages[$row['target']]) || in_array($row['from'], $paths, true)
                    || preg_match('~^/(admin|login|register|staff|bag|bag-branch|saved|account|setup|orders|reset-password|forgot-password|verify-email|notifications|logout|checkout|up)$~', $row['from'])) {
                    throw ValidationException::withMessages(['redirects' => 'Redirect only unused public paths to a current page. Check for retired targets and loops.']);
                }
            }
            if ($publish) {
                $state['published_revision'] = $state['revision'] + 1;
                $state['history'][$state['published_revision']] = ['branch' => $branch, 'settings' => Arr::except($next, self::IDS)];
                $state['published'] = $next;
                unset($state['draft']);
            } else {
                $state['draft'] = $next;
            }
            Discovery::write($state);
            $changed = array_values(array_filter(array_keys($next), fn ($key) => ($next[$key] ?? null) !== ($saved[$key] ?? null)));
            Activity::record('seo.'.$data['action'], $branch, 'shop', ['revision' => $state['revision']], [
                'revision' => $state['revision'] + 1, 'reason' => $data['reason'], 'fields' => $changed,
            ]);
        });

        return back()->with('success', $publish ? 'Discovery settings published.' : 'Private draft saved.');
    }
}
