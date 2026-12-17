<?php

namespace Database\Seeders;

use App\Models\User;
use App\Shop\Branding;
use App\Shop\Grants;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class HostedDemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('demo') || config('app.debug') || config('mail.default') !== 'array') {
            throw new RuntimeException('Hosted samples require demo mode, debug off and in-memory mail.');
        }

        DB::transaction(function () {
            Grants::lock();
            $shop = Branding::settings()->lockForUpdate()->firstOrFail();
            $email = 'owner@glassshop.test';
            if (User::where(['role' => 'owner', 'email' => $email])->exists()) {
                // Repeated deployments must preserve stock, settings and the current owner password.
                return;
            }
            if (User::exists() || DB::table('products')->exists() || DB::table('payment_methods')->exists()
                || $shop->name !== 'GlassShop' || $shop->logo_hash || json_decode($shop->content, true, flags: JSON_THROW_ON_ERROR)) {
                throw new RuntimeException('GlassShop demo seeding requires a fresh database.');
            }

            $password = env('HOSTED_DEMO_PASSWORD');
            if (! is_string($password) || strlen(trim($password)) < 12 || strlen($password) > 72) {
                throw new RuntimeException('Provide a private HOSTED_DEMO_PASSWORD of 12–72 bytes.');
            }

            $this->call(DatabaseSeeder::class);
            User::forceCreate([
                'name' => 'GlassShop Owner', 'role' => 'owner', 'email' => $email,
                'password' => $password, 'email_verified_at' => now(),
            ]);

            DB::table('products')->where('category', 'Eyeglasses')->update(['collection' => 'Everyday']);
            DB::table('products')->where('category', 'Sunglasses')->update(['collection' => 'Sun']);
            Branding::settings()->update(['content' => json_encode([
                'promotion' => 'Demo shop · Try the collection with fictional details only.',
                'footer' => 'This demo does not accept real payments or ship orders.',
                'policies' => 'Use fictional details and sample files only. Never send money.',
                'communications' => ['customer_email' => false, 'staff_email' => false],
            ], JSON_THROW_ON_ERROR)]);
        });
    }
}
