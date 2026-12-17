<!doctype html>
<html lang="en"><body style="font:16px/1.6 'DM Sans',Arial,sans-serif;color:#101b74;background:#fff">
<div style="max-width:520px;margin:auto;padding:24px">
<h1 style="color:{{ $settings['primary'] }};padding:12px 0;border-bottom:1px solid #ccdaf5">{{ $shop }}</h1>
@if($intro)<p>{{ $intro }}</p>@endif
<p>{{ $copy }}</p>
<a href="{{ $url }}" style="background:{{ $settings['accent'] }};color:white;padding:12px 18px;display:inline-block;border-radius:28px;text-decoration:none">{{ $title }}</a>
<p>Keep this {{ ($verification ?? false) ? 'code' : 'one-time link' }} private. Ignore this email if you did not expect it.</p>
</div></body></html>
