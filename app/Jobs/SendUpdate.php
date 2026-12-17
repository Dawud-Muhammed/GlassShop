<?php

namespace App\Jobs;

use App\Mail\GmailTransport;
use App\Models\User;
use App\Shop\Activity;
use App\Shop\Branding;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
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
        if (in_array(config('mail.default'), ['log', 'failover'], true)) {
            return;
        }
        $key = 'update-mail:'.$this->id;
        Cache::lock($key.':sending', 120)->block(5, function () use ($key) {
            if (Cache::has($key)) {
                return;
            }
            if ($this->deliver()) {
                Cache::put($key, true, now()->addDays(30));
            }
        });
    }

    private function deliver(): bool
    {
        // Only an opaque notification ID enters the queue. Re-check recipients on every retry.
        $user = User::find(DB::table('notifications')->where('id', $this->id)->value('user_id'));
        if (! $user || ! ($notice = Activity::inbox($user, false)->where('id', $this->id)->first())) {
            return false;
        }
        if (config('mail.default') === 'gmail' && GmailTransport::isReserved($user->email)) {
            return false;
        }
        $prefs = Branding::mail();
        if (! $prefs[$user->role === 'customer' ? 'customer_email' : 'staff_email']) {
            return false;
        }
        if ($notice->branch_id && $prefs['alert_recipients'] && ! in_array($user->id, $prefs['alert_recipients'], true)) {
            return false;
        }
        $settings = Branding::details($notice->branch_id);
        $brand = $settings['name'];
        $branch = $notice->branch_id ? DB::table('branches')->where('id', $notice->branch_id)->value('name') : null;
        Mail::send('mail.update', compact('brand', 'settings', 'notice', 'branch', 'prefs'), function ($message) use ($user, $brand, $prefs) {
            $message->from(config('mail.from.address'), $prefs['sender'] ?: $brand)->to($user->email, $user->name)->subject($brand.' · Shop update');
            if ($prefs['reply_to']) {
                $message->replyTo($prefs['reply_to']);
            }
        });

        return true;
    }
}
