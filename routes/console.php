<?php

use App\Models\User;
use Illuminate\Support\Facades\Artisan;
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
    $owner = new User($validator->validated());
    $owner->role = 'owner';
    $owner->save();
    $this->info('Owner created. Sign in at /staff/login and open /admin.');

    return 0;
})->purpose('Create a new shop owner using an unused email address.');

Schedule::command('orders:expire')->everyMinute()->withoutOverlapping();
