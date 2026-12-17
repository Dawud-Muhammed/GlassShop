<?php

namespace App\Http\Controllers;

use App\Mail\GmailTransport;
use App\Models\User;
use App\Notifications\AccountLink;
use App\Shop\Access;
use App\Shop\Activity;
use App\Shop\Grants;
use App\Shop\Region;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

class InvitationController extends Controller
{
    private function send(int $id, string $email, string $token): void
    {
        if (app()->environment('demo') && GmailTransport::isReserved($email)) {
            throw ValidationException::withMessages(['email' => 'Use a real email address for staff invitations.']);
        }
        Notification::route('mail', $email)->notify(new AccountLink($token, $id));
    }

    public function invite(Request $request): RedirectResponse
    {
        DB::transaction(function () use ($request) {
            Grants::lock();
            $branch = Access::requireBranch($request, 'staff.invite');
            $data = $request->validate([
                'name' => 'required|string|max:100', 'email' => 'required|email|max:254', 'phone' => 'required|string|max:32',
                'grants' => 'required|array|list|min:1|max:100', 'grants.*.branch_id' => 'required|integer|min:1', 'grants.*.role_id' => 'required|integer|min:1',
            ]);
            $email = mb_strtolower($data['email']);
            $rows = Grants::snapshot($request->user(), $data['grants']);
            abort_unless($rows && in_array($branch, array_column($rows, 'branch_id'), true), 403);
            $previous = DB::table('invitations')->where('email', $email)->whereNull('accepted_at')->whereNull('cancelled_at')->first();
            if (User::where('email', $email)->exists() || ($previous && $previous->expires_at > now()->toDateTimeString())) {
                throw ValidationException::withMessages(['email' => 'This email already has an account or pending invitation.']);
            }
            if ($previous) {
                DB::table('invitations')->where('id', $previous->id)->update(['cancelled_at' => now(), 'updated_at' => now()]);
            }
            $token = bin2hex(random_bytes(32));
            $id = DB::table('invitations')->insertGetId([
                'email' => $email, 'name' => $data['name'], 'phone' => Region::phone($data['phone']), 'branch_id' => $branch, 'inviter_id' => $request->user()->id,
                'grants' => json_encode($rows), 'digest' => hash('sha256', $token), 'expires_at' => now()->addDay(), 'created_at' => now(), 'updated_at' => now(),
            ]);
            foreach (collect($rows)->groupBy('branch_id') as $location => $local) {
                Activity::record('staff.invite', $location, "Invitation $id", [], ['roles' => $local->pluck('role_id')->all()]);
            }
            $this->send($id, $email, $token);
        });

        return back()->with('success', 'Invitation created. The link expires in 24 hours.');
    }

    public function change(Request $request, int $id, string $action): RedirectResponse
    {
        DB::transaction(function () use ($request, $id, $action) {
            Grants::lock();
            $branch = Access::requireBranch($request, 'staff.'.$action);
            $invite = DB::table('invitations')->where('branch_id', $branch)->where('id', $id)
                ->whereNull('cancelled_at')->whereNull('accepted_at')->lockForUpdate()->firstOrFail();
            abort_unless($request->user()->role === 'owner' || $request->user()->id === $invite->inviter_id, 403);
            $query = DB::table('invitations')->where('id', $id);
            if ($action === 'resend') {
                abort_unless(Grants::stillValid($invite), 403);
                $token = bin2hex(random_bytes(32));
                $query->update(['digest' => hash('sha256', $token), 'updated_at' => now(), 'expires_at' => now()->addDay()]);
                $this->send($id, $invite->email, $token);
            } else {
                $query->update(['cancelled_at' => now(), 'updated_at' => now()]);
            }
            Activity::record('staff.'.$action, $branch, "Invitation $id");
        });

        return back()->with('success', $action === 'resend' ? 'New link created. The old link is disabled.' : 'Invitation cancelled.');
    }

    public function accept(Request $request): RedirectResponse
    {
        $data = $request->validate(['email' => 'required|email|max:254', 'token' => 'required|string|size:64', 'password' => 'required|string|min:12|max:72|confirmed']);
        $user = DB::transaction(function () use ($data) {
            Grants::lock();
            $email = mb_strtolower($data['email']);
            $invite = DB::table('invitations')->where('email', $email)->where('digest', hash('sha256', $data['token']))
                ->whereNull('cancelled_at')->whereNull('accepted_at')->where('expires_at', '>', now())->lockForUpdate()->first();
            if (! $invite || ! Grants::stillValid($invite) || User::where('email', $email)->exists()) {
                throw ValidationException::withMessages(['email' => 'This invitation is invalid, expired or no longer available for that address.']);
            }
            $user = new User(['name' => $invite->name, 'email' => $email, 'password' => $data['password']]);
            $user->role = 'staff';
            $user->phone = $invite->phone;
            $user->email_verified_at = now();
            $user->save();
            Auth::setUser($user);
            foreach (json_decode($invite->grants, true) as $grant) {
                DB::table('branch_roles')->insert(['branch_id' => $grant['branch_id'], 'role_id' => $grant['role_id'], 'user_id' => $user->id]);
                Activity::record('staff.activate', $grant['branch_id'], "Staff $user->id", [], ['invitation' => $invite->id, 'role' => $grant['role_id']]);
            }
            DB::table('invitations')->where('id', $invite->id)->update(['accepted_at' => now(), 'updated_at' => now()]);
            Activity::notify($invite->inviter_id, 'A staff member accepted your invitation.', '/admin/access', $invite->branch_id, 'staff.view');

            return $user;
        });
        Auth::login($user);
        $request->session()->regenerate();

        return redirect('/admin')->with('success', 'Your staff account is ready.');
    }
}
