@php
    $price = fn($amount) => \App\Shop\Region::money($amount, $terms);
    $title = $payment ? 'Payment receipt' : 'Invoice';
    $color = fn($key) => preg_match('/^#[a-f0-9]{6}$/i', $terms[$key] ?? '')
        ? $terms[$key] : \App\Shop\Branding::BUSINESS[$key];
@endphp
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <title>{{ $title }} · {{ $document }}</title>
    <style>
        @font-face { font-family: 'DM Sans'; font-weight: 100 900; font-display: swap; src: url('/fonts/dm-sans-variable.woff2') format('woff2') }
        :root { --cobalt: {{ $color('primary') }}; --rose: {{ $color('accent') }}; --ink: #101b74 }
        * { box-sizing: border-box }
        body { font: 16px/1.5 'DM Sans',system-ui,sans-serif; background: #fff; margin: 0 auto; padding: 2rem 5vw; max-width: 55rem; color: var(--ink); overflow-wrap: anywhere }
        header, footer { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: 1rem }
        img { display: block; max-width: min(100%, 180px); height: 48px; object-fit: contain; object-position: left }
        p, h1, h2 { margin: .25em 0 }
        header { border-bottom: 1px solid #c6d3f7; padding-bottom: 1.5rem; margin-bottom: 1.5rem }
        h1, h2, th { color: var(--cobalt) }
        h1 { font-size: 1.5rem }
        h2 { font-size: 1.1rem }
        .text { white-space: pre-line }
        table { width: 100%; border-collapse: collapse; margin: 1.5rem 0; font-variant-numeric: tabular-nums }
        th, td { text-align: right; padding: .6em; border-bottom: 1px solid #c6d3f7; vertical-align: top }
        th:first-child, td:first-child { text-align: left; width: 46% }
        tr { break-inside: avoid }
        small { display: block }
        button { font: inherit; background: var(--rose); font-weight: 700; min-height: 44px; margin-top: .6rem; color: white; border: 0; padding: .7em 1em; border-radius: 2em; cursor: pointer }
        button:hover { background: color-mix(in srgb, var(--rose), black 12%) }
        button:focus-visible { outline: 3px solid var(--cobalt); outline-offset: 3px }
        footer { margin-top: 2rem }
        @media (max-width: 540px) { table { font-size: .85rem } th, td { padding-inline: .2em } }
        @media print { :root { --cobalt: black } body { color: black; font-size: 10pt; padding: 0 } nav, button { display: none } @page { margin: 15mm } }
    </style>
</head>
<body>
<header>
    <div>
        @if (!empty($terms['logoUrl']))
            <img alt="" src="/shop-history/logo/{{ basename($terms['logoUrl']) }}">
        @endif
        <h2>{{ $terms['name'] ?? $order->branch_name }}</h2>
        <div>{{ implode(' · ', array_filter([$terms['legal_name'] ?? '', $terms['business_id'] ?? ''])) }}</div>
        <div class="text">{{ $terms['addresses'] ?? '' }}</div>
        <div class="text">{{ $terms['contacts'] ?? '' }}</div>
    </div>
    <div>
        <h1>{{ $title }}</h1>
        <strong>{{ $document }}</strong>
        <p>Issued {{ \App\Shop\Region::stamp($issued, $terms) }}</p>
        <p>Order {{ $order->number }}</p>
        <button type="button" onclick="window.print()">Print or save PDF</button>
    </div>
</header>
<h2>{{ $order->branch_name }}</h2>
<p>{{ implode(' · ', array_filter([$terms['branch_address'] ?? '', $terms['branch_phone'] ?? ''])) }}</p>
@if ($contact)
    <p>Customer {{ $order->name }} · {{ $order->phone }}</p>
@endif
<p>{{ $order->fulfillment === 'delivery' ? 'Owner-arranged delivery' : 'Branch pickup' }} · {{ $terms['lens']['label'] ?? $order->lens }}</p>
<table>
    <thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
    <tbody>
        @foreach ($order->items as $line)
            <tr>
                <td>
                    <strong>{{ $line->name }}</strong>
                    <small>{{ implode(' · ', array_filter([$line->sku, $line->variant['finish'] ?? '', $line->variant['fit'] ?? '', $line->variant['lens_type'] ?? '', $line->variant['lens_color'] ?? ''])) }}</small>
                </td>
                <td>{{ $line->quantity }}</td><td>{{ $price($line->price) }}</td><td>{{ $price($line->price * $line->quantity) }}</td>
            </tr>
        @endforeach
        @foreach ($charges as $charge)
            <tr><td colspan="3">{{ $charge['label'] }}{{ !empty($charge['included']) ? ' (included)' : '' }}</td><td>{{ $price($charge['amount']) }}</td></tr>
        @endforeach
        <tr><th colspan="3">Agreed total</th><th>{{ $price($quote->total) }}</th></tr>
        @if ($payment)
            <tr><th colspan="3">Verified payment</th><th>{{ $price($payment->amount) }}</th></tr>
        @endif
    </tbody>
</table>
@if ($payment)
    @php($destination = json_decode($payment->destination, true))
    <h2>{{ $payment->provider }} · {{ $payment->reference }}</h2>
    <p>Received by {{ $destination['holder'] }} · {{ $destination['account'] }}</p>
    <p>Transfer date {{ \Carbon\CarbonImmutable::parse($payment->payment_date)->format($terms['date_format']) }}</p>
    <p>This receipt covers this verified transfer only.</p>
@else
    <p>Use the order page to check the current balance and active payment instructions.</p>
@endif
<footer>
    <div class="text">{{ $terms[$order->fulfillment] ?? '' }}</div>
    <div class="text">{{ $terms['receipt_footer'] ?? '' }}</div>
</footer>
</body>
</html>
