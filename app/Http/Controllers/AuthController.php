<?php

namespace App\Http\Controllers;

use App\Mail\GmailTransport;
use App\Models\User;
use App\Notifications\AccountLink;
use App\Notifications\VerifyAddress;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Favorites;
use App\Shop\Grants;
use App\Shop\Region;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class AuthController extends Controller
{
    public function login(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'email' => ['required', 'string', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:255'],
        ]);
        $staff = $request->is('staff/login');
        $data['email'] = mb_strtolower($data['email']);
        $data['suspended_at'] = null;
        $data['role'] = $staff ? ['staff', 'owner'] : 'customer';
        if (! Auth::attemptWhen($data, fn (User $user) => ! $staff || Access::branches($user))) {
            throw ValidationException::withMessages(['email' => 'Check your email, password and sign-in page.']);
        }
        $request->session()->regenerate();
        $request->session()->put('session_version', (int) $request->user()->session_version);
        if ($staff) {
            $request->session()->forget('url.intended');

            return redirect('/admin');
        }

        return $this->shopperDestination($request);
    }

    public function register(Request $request): RedirectResponse
    {
        if (is_string($request->input('email'))) {
            $request->merge(['email' => mb_strtolower($request->input('email'))]);
        }
        $data = $request->validate([
            'role' => 'missing', 'roles' => 'missing', 'role_id' => 'missing', 'owner' => 'missing', 'is_owner' => 'missing', 'is_admin' => 'missing',
            'branch' => 'missing', 'branch_id' => 'missing', 'branches' => 'missing', 'permissions' => 'missing', 'permission' => 'missing', 'grants' => 'missing',
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'string', 'email', 'max:254', 'unique:users,email'],
            'password' => ['required', 'string', 'min:10', 'max:72', 'confirmed'],
        ]);
        $user = DB::transaction(function () use ($data) {
            Grants::lock();
            if (User::where('email', $data['email'])->exists() || DB::table('invitations')->where('email', $data['email'])->whereNull('accepted_at')->whereNull('cancelled_at')->where('expires_at', '>', now())->exists()) {
                throw ValidationException::withMessages(['email' => 'This email is already in use.']);
            }

            return User::create($data);
        });
        Auth::login($user);
        $request->session()->regenerate();

        return $this->shopperDestination($request)->with('success', 'Your account is ready.');
    }

    private function shopperDestination(Request $request): RedirectResponse
    {
        app(Favorites::class)->merge();
        $path = parse_url((string) $request->session()->get('url.intended'), PHP_URL_PATH);
        if (str_starts_with((string) $path, '/admin')) {
            $request->session()->forget('url.intended');
        }

        return redirect()->intended('/');
    }

    public function forgot(Request $request): RedirectResponse
    {
        $email = $request->validate(['email' => 'required|email|max:254'])['email'];
        Password::sendResetLink(['email' => mb_strtolower($email), 'suspended_at' => null], function (User $user, string $token) {
            $user->notify(new AccountLink($token));
        });

        return back()->with('success', 'If the account is active, a password reset link will arrive by email.');
    }

    public function reset(Request $request): RedirectResponse
    {
        $data = $request->validate(['email' => 'required|email|max:254', 'token' => 'required|string|max:128', 'password' => 'required|string|min:12|max:72|confirmed']);
        $data['email'] = mb_strtolower($data['email']);
        $data['suspended_at'] = null;
        $status = DB::transaction(function () use ($data) {
            User::where('email', $data['email'])->lockForUpdate()->first();

            return Password::reset($data, function (User $user, string $password) {
                $user->password = $password;
                $user->revokeSessions();
                Activity::notify($user->id, 'Your password changed. All sessions ended.', '/account');
            });
        });
        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => 'This reset link is invalid or has expired.']);
        }
        $role = User::where('email', $data['email'])->value('role');

        return redirect($role === 'customer' ? '/login' : '/staff/login')->with('success', 'Password changed. Sign in again.');
    }

    private function canVerifyEmail(User $user): bool
    {
        return ! app()->environment('demo') || ! GmailTransport::isReserved($user->email);
    }

    public function profile(Request $request)
    {
        $user = $request->user();

        return Inertia::render('Profile', [
            'verified' => $user->hasVerifiedEmail(),
            'canVerifyEmail' => $this->canVerifyEmail($user),
            'phone' => $user->phone,
        ]);
    }

    public function sendCode(Request $request): RedirectResponse
    {
        if (! $this->canVerifyEmail($request->user())) {
            throw ValidationException::withMessages(['code' => 'This sample email address cannot receive verification codes.']);
        }
        VerifyAddress::issue($request->user());

        return back()->with('success', 'Check your email for a verification code.');
    }

    public function verify(Request $request): RedirectResponse
    {
        $code = $request->validate(['code' => 'required|string|digits:8'])['code'];
        DB::transaction(function () use ($request, $code) {
            $user = User::lockForUpdate()->findOrFail($request->user()->id);
            if (! VerifyAddress::valid($user, $code)) {
                throw ValidationException::withMessages(['code' => 'The code is invalid or expired. Request a new code.']);
            }
            $user->markEmailAsVerified();
            Activity::notify($user->id, 'Your email has been verified.', '/account');
        });

        return back()->with('success', 'Email verified.');
    }

    public function update(Request $request, string $action): RedirectResponse
    {
        $data = $request->validate(match ($action) {
            'profile' => ['name' => 'required|string|max:100', 'phone' => 'nullable|string|max:32'],
            'password' => ['current_password' => 'required|string|current_password', 'password' => 'required|string|min:12|max:72|confirmed'],
            'sessions' => ['current_password' => 'required|string|current_password'],
        });
        DB::transaction(function () use ($data, $action, $request) {
            $user = User::lockForUpdate()->findOrFail($request->user()->id);
            abort_if($user->suspended_at || $user->session_version !== $request->user()->session_version, 403);
            if ($action === 'profile') {
                $user->name = $data['name'];
                $user->phone = isset($data['phone']) ? Region::phone($data['phone']) : null;
                $user->save();
            } else {
                if ($action === 'password') {
                    $user->password = $data['password'];
                    Password::deleteToken($user);
                }
                $user->revokeSessions();
                $request->session()->regenerate();
                $request->session()->put('session_version', $user->session_version);
                Auth::setUser($user);
            }
            Activity::notify($user->id, match ($action) {
                'profile' => 'Your account profile changed.',
                'password' => 'Your password changed. Other sessions ended.',
                'sessions' => 'You signed out of all other sessions.',
            }, '/account');
        });

        return back()->with('success', 'Account settings saved.');
    }

    public function logout(Request $request): RedirectResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        Inertia::clearHistory();
        $request->session()->regenerateToken();

        return redirect('/');
    }
}
