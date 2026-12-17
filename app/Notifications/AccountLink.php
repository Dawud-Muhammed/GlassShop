<?php

namespace App\Notifications;

use App\Shop\Branding;
use App\Shop\Grants;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;

class AccountLink extends Notification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 4;

    public array $backoff = [30, 120, 600];

    public function __construct(public string $token, public ?int $invitation = null)
    {
        $this->afterCommit();
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function shouldSend(object $notifiable, string $channel): bool
    {
        // Never write an account activation or recovery secret to a log file.
        if (in_array(config('mail.default'), ['log', 'failover'], true)) {
            return false;
        }
        if (! $this->invitation) {
            return ! $notifiable->suspended_at && Password::tokenExists($notifiable, $this->token);
        }
        $invite = DB::table('invitations')->where('id', $this->invitation)->where('digest', hash('sha256', $this->token))
            ->whereNull('accepted_at')->whereNull('cancelled_at')->where('expires_at', '>', now())->first();

        return $invite && $invite->email === $notifiable->routeNotificationFor('mail') && Grants::stillValid($invite);
    }

    public function toMail(object $notifiable): MailMessage
    {
        $settings = Branding::details();
        $prefs = Branding::mail();
        $shop = $settings['name'];
        $intro = $prefs[$this->invitation ? 'invite_intro' : 'reset_intro'];
        $title = $this->invitation ? 'Activate your staff account' : 'Reset your password';
        // Fragment identifiers stay out of access logs and referrer headers.
        $url = rtrim(config('app.url'), '/').($this->invitation ? '/staff/activate' : '/reset-password').'#'.$this->token;
        $copy = $this->invitation ? 'You have been invited to join the shop team. Use this email address and choose a password within 24 hours.' : 'Use this email address to choose a new password within one hour.';

        $message = (new MailMessage)->from(config('mail.from.address'), $prefs['sender'] ?: $shop)
            ->subject("$shop · $title")->view('mail.account', compact('shop', 'settings', 'title', 'copy', 'intro', 'url'));
        if ($prefs['reply_to']) {
            $message->replyTo($prefs['reply_to']);
        }

        return $message;
    }
}
