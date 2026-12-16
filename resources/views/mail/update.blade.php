<!doctype html>
<html lang="en"><body style="font:16px/1.6 Arial,sans-serif;color:#061953">
<div style="max-width:520px;margin:auto;padding:24px">
<h1 style="background:#123cdc;color:white;padding:20px;border-radius:14px">{{ $brand }}</h1>
@if($branch)<strong>{{ $branch }}</strong>@endif
<p>{{ $notice->message }}</p>
<a href="{{ url('/notifications') }}" style="background:#cc0d40;color:white;padding:12px 18px;display:inline-block;border-radius:28px;text-decoration:none">View updates</a>
@if($branch)<p>Use staff sign-in and select {{ $branch }} to see this update.</p>@endif
</div></body></html>
