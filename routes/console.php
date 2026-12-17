<?php

use App\Models\User;
use App\Shop\Branding;
use App\Shop\Grants;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Validator;

Artisan::command('luma:owner {email}', function (string $email) {
    $data = ['name' => $this->ask('Owner name'), 'email' => mb_strtolower(trim($email)),
        'password' => $this->secret('New password (12 to 72 characters)'),
        'password_confirmation' => $this->secret('Repeat password')];
    $validator = Validator::make($data, [
        'name' => 'required|string|max:100', 'email' => 'required|email|max:254|unique:users,email',
        'password' => 'required|string|min:12|max:72|confirmed',
    ]);
    if ($validator->fails()) {
        foreach ($validator->errors()->all() as $message) {
            $this->error($message);
        }

        return 1;
    }
    $created = DB::transaction(function () use ($validator) {
        Grants::lock();
        $row = Branding::settings()->lockForUpdate()->firstOrFail();
        $data = $validator->validated();
        if (User::where('role', 'owner')->orWhere('email', $data['email'])->exists()
            || DB::table('invitations')->where('email', $data['email'])->whereNull('accepted_at')->whereNull('cancelled_at')->where('expires_at', '>', now())->exists()) {
            return false;
        }
        $owner = new User($data);
        $owner->role = 'owner';
        $owner->save();
        $content = json_decode($row->content, true);
        if (! $content && ! $row->logo_hash && $row->name === 'GlassShop' && ! DB::table('orders')->exists()
            && ! User::whereKeyNot($owner->id)->exists() && ! DB::table('payment_methods')->exists()) {
            $content['onboarding'] = 1;
            Branding::settings()->update(['content' => json_encode($content)]);
        }

        return true;
    });
    if (! $created) {
        $this->error('This shop already has an owner or this address is in use.');

        return 1;
    }
    $this->info('Owner created. Sign in at /staff/login and open /admin/settings.');

    return 0;
})->purpose('Activate the first owner of an unclaimed shop.');

Schedule::command('orders:expire')->everyMinute()->withoutOverlapping();
