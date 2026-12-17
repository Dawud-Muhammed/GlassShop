<?php

namespace App\Shop;

use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SettingRevisions
{
    private const IMAGES = ['logo_hash', 'icon_hash', 'hero_hash'];

    private array $content;

    public function __construct(private object $row)
    {
        $this->content = json_decode($row->content, true);
    }

    public function values(string $scope): array
    {
        if ($scope !== 'business') {
            return Arr::only($this->content['overrides'][$scope] ?? [], Branding::OVERRIDES);
        }
        $defaults = Branding::CONTENT + Branding::BUSINESS;

        return [
            'name' => $this->row->name, 'logo_hash' => $this->row->logo_hash, 'icon_hash' => $this->row->icon_hash, 'hero_hash' => $this->content['hero_hash'] ?? null,
        ] + Arr::only($this->content, array_keys($defaults)) + $defaults +
        Arr::only($this->content['communications'] ?? [], array_keys(Branding::COMMUNICATIONS)) + Branding::COMMUNICATIONS;
    }

    public function version(): int
    {
        return (int) ($this->content['version'] ?? 0);
    }

    public function setupStep(): ?int
    {
        return $this->content['onboarding'] ?? null;
    }

    public function editor(string $scope, bool $showHistory, array $keys): array
    {
        $draft = $this->content['drafts'][$scope] ?? null;
        $public = Arr::only($this->values($scope), $keys);
        $history = [];
        if ($showHistory) {
            foreach (array_reverse($this->content['history'][$scope] ?? []) as $entry) {
                $history[] = Arr::except($entry, ['snapshot']) + ['values' => Arr::only($entry['snapshot'], $keys)];
            }
        }

        return [
            'published' => $public,
            'draft' => $draft !== null ? Arr::only($draft, $keys) : null,
            'history' => $history,
        ];
    }

    // The current branch cannot grant financial powers over another branch.
    public static function financeAuthority(Request $r, bool $publish): bool
    {
        if ($r->user()->role === 'owner') {
            return true;
        }
        $needed = ['settings.view', 'settings.finance'];
        if ($publish) {
            $needed[] = 'settings.publish';
        }
        $branches = DB::table('branches')->where('active', true)->pluck('id');

        return $branches->isNotEmpty() && $branches->every(fn ($id) => ! array_diff($needed, Access::permissions($r->user(), $id)));
    }

    public static function permitted(Request $r, int $branch): array
    {
        $permissions = Access::permissions($r->user(), $branch);
        if ($r->user()->role === 'owner') {
            return [...array_keys(Branding::CONTENT + Branding::BUSINESS + Branding::COMMUNICATIONS), 'name', ...self::IMAGES];
        }
        $keys = [];
        if (in_array('content.manage', $permissions, true)) {
            $keys = array_diff(array_keys(Branding::CONTENT), ['featured_model', 'delivery_enabled']);
        }
        if (in_array('settings.update', $permissions, true)) {
            array_push($keys, 'size_guide', 'footer', 'services', 'fitting', 'preparation', 'dimensions');
        }
        if (in_array('settings.finance', $permissions, true) && self::financeAuthority($r, false)) {
            array_push($keys, ...array_diff(SettingValues::FINANCE, ['currency', 'precision']));
        }

        return array_values($keys);
    }

    public function checkVersion(int $input): void
    {
        if ($input !== $this->version()) {
            throw ValidationException::withMessages(['version' => 'Someone changed settings in another tab. Compare the current values with your edits before retrying.']);
        }
    }

    public function setup(int $branch, int $step): void
    {
        $current = $this->setupStep();
        abort_if(! $current, 403);
        if ($step > $current + 1) {
            throw ValidationException::withMessages(['step' => 'Finish the preceding setup steps first.']);
        }
        if ($step === 8) {
            if (! empty($this->content['drafts'])) {
                throw ValidationException::withMessages(['step' => 'Publish or discard all saved drafts before completing setup.']);
            }
            unset($this->content['onboarding']);
        } else {
            $this->content['onboarding'] = $step;
        }
        $this->store([]);
        Activity::record('settings.setup', $branch, 'shop', ['step' => $current], ['step' => $step]);
    }

    private function store(array $changes): void
    {
        $this->content['version'] = $this->version() + 1;
        Branding::settings()->update($changes + ['content' => json_encode($this->content, JSON_THROW_ON_ERROR)]);
    }

    private function images(Request $r, array $before): array
    {
        $changes = [];
        foreach (['logo', 'icon', 'hero'] as $kind) {
            $hash = $kind.'_hash';
            if ($kind !== 'hero' && ($this->row->{$hash} ?? null)) {
                Branding::retain(base64_decode($this->row->{$kind.'_base64'}));
            }
            if ($r->hasFile($kind)) {
                $changes[$hash] = Branding::retain($r->file($kind)->get());
            } elseif ($r->boolean('reset_'.$kind)) {
                $changes[$hash] = null;
            } elseif (array_key_exists($hash, $before)) {
                $changes[$hash] = $before[$hash];
            }
        }

        return $changes;
    }

    private function publishIdentity(array $after): array
    {
        $changes = ['name' => $after['name']];
        foreach (['logo', 'icon'] as $kind) {
            $hash = $after[$kind.'_hash'];
            if ($hash === $this->row->{$kind.'_hash'}) {
                continue;
            }
            $asset = $hash ? Branding::archived($hash) : null;
            $changes[$kind.'_hash'] = $hash;
            $changes[$kind.'_mime'] = $asset['mime'] ?? null;
            $changes[$kind.'_base64'] = $asset ? base64_encode($asset['bytes']) : null;
        }
        if ($after['hero_hash']) {
            Branding::archived($after['hero_hash']);
        }

        return $changes;
    }

    private function diff(array $after, array $before): array
    {
        return Arr::where($after, fn ($value, $key) => ! array_key_exists($key, $before) || $before[$key] !== $value);
    }

    public function change(Request $r, int $branch, string $scope, string $operation, array $values, string $reason, bool $legacy = false): void
    {
        $user = $r->user();
        $central = $scope === 'business';
        $before = $this->values($scope);
        $draft = $this->content['drafts'][$scope] ?? null;
        $permitted = $central ? self::permitted($r, $branch) : Branding::OVERRIDES;
        $can = fn ($key) => Access::allows($user, $key, $branch);
        abort_unless($can('settings.view') && ($central ? $permitted : $can('settings.branch')), 403);
        if ($operation === 'publish' || $operation === 'restore') {
            abort_unless($can('settings.publish'), 403);
        }
        if ($operation === 'restore') {
            abort_unless($can('settings.restore') && $can('audit.view'), 403);
        }
        if ($draft !== null) {
            if ($legacy || $operation === 'restore') {
                throw ValidationException::withMessages(['version' => 'A saved draft is pending. Publish or discard it before replacing settings.']);
            }
            abort_if(array_diff(array_keys($this->diff($draft, $before)), $permitted), 403);
        }
        if ($operation === 'discard') {
            unset($this->content['drafts'][$scope]);
            $this->store([]);
            Activity::record('settings.discard', $branch, 'settings:'.$scope, [], ['version' => $this->version(), 'reason' => $reason]);

            return;
        }
        $restore = null;
        if ($operation === 'restore') {
            $restore = $r->integer('restore');
            $target = collect($this->content['history'][$scope] ?? [])->firstWhere('version', $restore);
            abort_unless($target, 404);
            $values = Arr::except($target['snapshot'], self::IMAGES);
            $images = Arr::only($target['snapshot'], self::IMAGES);
        } elseif ($central && $user->role === 'owner') {
            $images = $this->images($r, $draft ?? $before);
        } else {
            $images = [];
        }

        if ($central) {
            $candidate = $images + $values + ($draft ?? $before);
            $changed = $this->diff($candidate, $before);
            abort_if(array_diff(array_keys($changed), $permitted), 403);
            abort_if(array_intersect(array_keys($changed), SettingValues::FINANCE) && ! self::financeAuthority($r, $operation !== 'draft'), 403);
            $validated = SettingValues::validate(Arr::except($changed, self::IMAGES), $before, false);
            $after = $images + $validated + $before;
        } else {
            $after = SettingValues::validate($values, $before, true);
        }

        $keys = array_values(array_unique([...array_keys($this->diff($after, $before)), ...array_keys($this->diff($before, $after))]));
        $version = $this->version() + 1;
        $summary = ['version' => $version, 'reason' => $reason, 'fields' => $keys, 'restored_from' => $restore];
        $changes = [];
        if ($operation === 'draft') {
            $this->content['drafts'][$scope] = $after;
        } else {
            if ($central) {
                CurrencyCutover::apply($before, $after, $r->input('cutover') ?? [], $branch);
                if ($before['currency'] !== $after['currency'] || $before['precision'] !== $after['precision']) {
                    $this->content['last_currency_method_id'] = DB::table('payment_methods')->max('id') ?? 0;
                }
                $changes = $this->publishIdentity($after);
                $this->content = Arr::only($after, [...array_keys(Branding::CONTENT + Branding::BUSINESS), 'hero_hash']) + $this->content;
                $this->content['communications'] = Arr::only($after, array_keys(Branding::COMMUNICATIONS));
            } else {
                $this->content['overrides'][$scope] = $after;
            }
            unset($this->content['drafts'][$scope]);
            $this->content['history'][$scope] ??= [[
                'version' => 0, 'at' => null, 'by' => null, 'branch' => null, 'reason' => 'Initial settings', 'fields' => [], 'snapshot' => $before,
            ]];
            $this->content['history'][$scope][] = $summary + [
                'at' => now()->toIso8601String(), 'actor' => $user->id, 'by' => $user->name, 'branch' => $branch, 'snapshot' => $after,
            ];
        }
        $this->store($changes);
        Activity::record('settings.'.$operation, $branch, 'settings:'.$scope, ['version' => $version - 1], $summary);
    }
}
