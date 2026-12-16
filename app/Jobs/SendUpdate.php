<?php

namespace App\Jobs;

use App\Models\User;
use App\Shop\Activity;
use App\Shop\Branding;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

class SendUpdate implements ShouldQueue
{
    use Queueable;

    public int $tries = 4;

    public array $backoff = [30, 120, 600];

    public function __construct(public string $id) {}

    public function handle(): void
    {
        // Only an opaque notification ID enters the queue. Re-check recipients on every retry.
        $user = User::find(DB::table('notifications')->where('id', $this->id)->value('user_id'));
        if (! $user || ! ($notice = Activity::inbox($user, false)->where('id', $this->id)->first())) {
            return;
        }
        $brand = Branding::details()['name'];
        $branch = $notice->branch_id ? DB::table('branches')->where('id', $notice->branch_id)->value('name') : null;
        Mail::send('mail.update', compact('brand', 'notice', 'branch'), fn ($message) => $message
            ->to($user->email, $user->name)->subject($brand.' · Shop update'));
    }
}
