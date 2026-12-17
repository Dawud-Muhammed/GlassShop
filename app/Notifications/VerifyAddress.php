<?php

namespace App\Notifications;

use App\Shop\Branding;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\Cache;

final class VerifyAddress extends Notification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 4;

    public array $backoff = [30, 90, 180];

    public function __construct(public string $code)
    {
        $this->afterCommit();
    }

    private static function key(object $user): string
    {
        return 'verify-email:'.hash('sha256', implode(':', [$user->id, $user->email, $user->session_version]));
    }

    public static function issue(object $user): void
    {
        if ($user->hasVerifiedEmail()) {
            return;
        }
        $code = (string) random_int(10000000, 99999999);
        Cache::put(self::key($user), hash_hmac('sha256', $code, config('app.key')), now()->addMinutes(15));
        $user->notify(new self($code));
    }

    public static function valid(object $user, string $code): bool
    {
        return ! $user->suspended_at && ! $user->hasVerifiedEmail() &&
            hash_equals(Cache::get(self::key($user), ''), hash_hmac('sha256', $code, config('app.key')));
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function shouldSend(object $notifiable, string $channel): bool
    {
        return ! in_array(config('mail.default'), ['log', 'failover'], true) && self::valid($notifiable, $this->code);
    }

    public function toMail(object $notifiable): MailMessage
    {
        $settings = Branding::details();
        $prefs = Branding::mail();
        $shop = $settings['name'];
        $title = 'Verify your email';
        $intro = 'Your verification code is '.$this->code;
        $copy = 'Enter the code on your account page within 15 minutes.';
        $verification = true;
        $url = rtrim(config('app.url'), '/').'/account';
        $mail = (new MailMessage)->from(config('mail.from.address'), $prefs['sender'] ?: $shop)
            ->subject($shop.' · '.$title)->view('mail.account', compact('shop', 'settings', 'title', 'intro', 'copy', 'url', 'verification'));
        if ($prefs['reply_to']) {
            $mail->replyTo($prefs['reply_to']);
        }

        return $mail;
    }
}
