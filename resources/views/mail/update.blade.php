<!doctype html>
<html lang="en"><body style="font:16px/1.6 'DM Sans',Arial,sans-serif;color:#101b74;background:#fff">
<div style="max-width:520px;margin:auto;padding:24px">
<h1 style="color:{{ $settings['primary'] }};padding:12px 0;border-bottom:1px solid #ccdaf5">{{ $brand }}</h1>
@if($prefs['update_intro'])<p>{{ $prefs['update_intro'] }}</p>@endif
@if($branch)<strong>{{ $branch }}</strong>@endif
<p>{{ $notice->message }}</p>
<a href="{{ url('/notifications') }}" style="background:{{ $settings['accent'] }};color:white;padding:12px 18px;display:inline-block;border-radius:28px;text-decoration:none">View updates</a>
@if($branch)<p>Use staff sign-in and select {{ $branch }} to see this update.</p>@endif
</div></body></html>
