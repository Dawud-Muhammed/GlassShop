// Run from the repository after all passes. Input traces contain event classes and timing only.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
const dir = 'docs/glass/perf/'
const modes = ['before', 'enhanced', 'light', 'auto']
const devices = ['desktop', 'phone']
const pct = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)]
const ms = (value) => Math.round(value)
const pair = (a) => ms(pct(a, 0.5)) + ' / ' + ms(pct(a, 0.95))
const count = (rows, name) => rows.filter((r) => r.name === name).length
const measurements = {}
const comparisons = [
    'mode,profile,action,baseline_p95_ms,p95_ms,change_ms,change_percent,repeat_indicated,first_in_each_pass_ms',
]
const timings = [
    'mode,profile,action,event,n,browser_entries,p50_ms,p95_ms,budget_ms,status,individual_estimates_when_n_below_30',
]
const operations = [
    'mode,profile,pass,selected,end,reason,end_reason,lens_moves,lcp_ms,cls,lab_slowest_interaction_ms,html_bytes,initial_js_bytes,initial_media_and_font_bytes,after_js_bytes,navigation_ttfb_ms,navigation_transfer_ms,bag_start_ms,bag_response_wait_ms,bag_transfer_ms,bag_bytes,bag_total_ms,shop_long_tasks,shop_longest_ms,shop_first_scroll_percent,shop_repeat_scroll_percent,staff_first_scroll_percent,staff_repeat_scroll_percent',
]
const frames = [
    'trace,begins,draws,dropped_events,presentations,layouts,paints,listener_start,listener_end,DOM_start,DOM_end,heap_start,heap_end',
]
const actions = [
    ['card', 'pointerover', 'Hover'],
    ['card', 'pointerout', 'Leave'],
    ['tab', 'focusin', 'Category focus'],
    ['tab', 'pointerdown', 'Press'],
    ['tab', 'pointerup', 'Release'],
    ['tab', 'click', 'Category'],
    ['search', 'keydown', 'Search key'],
    ['search', 'input', 'Search input'],
    ['guide', 'click', 'Size guide'],
    ['card', 'keydown', 'Guide Escape'],
    ['quick', 'click', 'Quick view'],
    ['quick', 'click', 'Compare choice'],
    ['save', 'click', 'Favorite'],
    ['buy', 'click', 'Bag feedback'],
]
for (const device of devices) {
    measurements[device] = {}
    for (const mode of modes) {
        const runs = [1, 2, 3].map((i) =>
            JSON.parse(readFileSync(dir + mode + '-' + device + '-' + i + '.json')),
        )
        const data = (measurements[device][mode] = { runs })
        for (const p of runs) {
            assert.equal(p.problems.length, 0, p.id)
            const b = p.cart.requests[0],
                cold = p.cold
            const c = (rows) => rows?.map((s) => s.missed60.toFixed(1)) ?? ['', '']
            const longest = Math.max(...p.events.filter((e) => e[3] > 0).map((e) => e[2]))
            operations.push(
                [
                    mode,
                    device,
                    p.id.at(-1),
                    p.actual,
                    p.modeEnd,
                    p.reason,
                    p.reasonEnd,
                    p.lensMoves,
                    ms(cold.lcp),
                    cold.cls.toFixed(4),
                    longest,
                    cold.html,
                    cold.js,
                    cold.media,
                    p.extraBytes?.js,
                    ms(cold.server),
                    ms(cold.transfer),
                    ms(b.delay),
                    ms(b.server),
                    ms(b.transfer),
                    b.bytes,
                    ms(p.cart.total),
                    p.long.length,
                    Math.max(0, ...p.long.map((l) => l[1])),
                    ...c(p.scroll.length ? p.scroll : null),
                    ...c(p.dashboard),
                ].join(','),
            )
        }
        const p = runs[0]
        const events = JSON.parse(gunzipSync(readFileSync(dir + p.id + '.json.gz'))).traceEvents
        const [start, end] = p.cycles
        frames.push(
            [
                p.id,
                ...[
                    'BeginFrame',
                    'DrawFrame',
                    'DroppedFrame',
                    'AnimationFrame::Presentation',
                    'Layout',
                    'Paint',
                ].map((k) => count(events, k)),
                start.jsEventListeners,
                end.jsEventListeners,
                start.nodes,
                end.nodes,
                start.heap,
                end.heap,
            ].join(','),
        )
        for (const [target, kind, label] of actions) {
            if (device === 'phone' && target === 'card' && kind.startsWith('pointer')) continue
            const values = []
            const first = []
            let observed = 0
            for (const run of runs) {
                const countBefore = values.length
                let quickClicks = 0
                for (const [a, k, t, estimate] of run.gestures) {
                    if (a !== target || k !== kind) continue
                    if (target === 'quick' && quickClicks++ !== (label === 'Quick view' ? 0 : 1)) continue
                    const event = run.events.find(([type, time]) => type === k && Math.abs(time - t) < 0.15)
                    if (event) observed++
                    values.push(event?.[2] ?? estimate)
                }
                if (values.length > countBefore) first.push(ms(values[countBefore]))
            }
            const n = values.length
            if (!n) continue
            const p95 = ms(pct(values, 0.95))
            const baseline = measurements[device].before[label]
            if (n >= 30 && baseline?.n >= 30) {
                const change = p95 - baseline.p95
                comparisons.push(
                    [
                        mode,
                        device,
                        label,
                        baseline.p95,
                        p95,
                        change,
                        ((change * 100) / baseline.p95).toFixed(1),
                        change >= 16 && change > 0.1 * baseline.p95 ? 'yes' : 'no',
                        first.join(' '),
                    ].join(','),
                )
            }
            const status = n < 30 ? 'few' : p95 > 100 ? 'over' : observed === n ? 'within' : 'estimate'
            timings.push(
                [
                    mode,
                    device,
                    label,
                    kind,
                    n,
                    observed,
                    ...(n < 30 ? ['', ''] : [ms(pct(values, 0.5)), p95]),
                    100,
                    status,
                    n < 30 ? values.map(ms).join(' ') : '',
                ].join(','),
            )
            data[label] = {
                n,
                p95,
                observed,
                cell: n < 30 ? values.map(ms).join(' · ') : pair(values) + (observed < n ? '*' : ''),
            }
        }
    }
}
writeFileSync(dir + 'interactions.csv', timings.join('\n') + '\n')
writeFileSync(dir + 'operations.csv', operations.join('\n') + '\n')
writeFileSync(dir + 'frames.csv', frames.join('\n') + '\n')
writeFileSync(dir + 'changes.csv', comparisons.join('\n') + '\n')

const table = [
    '| View and action | Profile and sample count | Before | Enhanced | Lightweight | Automatic mode result | Budget | Verdict and trace |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
]
function line(device, label, n, cells, budget, verdict) {
    const suffix = label === 'Inventory scroll' ? '-1-staff' : '-1'
    const link = '[trace](glass/perf/auto-' + device + suffix + '.json.gz)'
    table.push(
        ['', label, device + ' · ' + n, ...cells, budget, verdict + ' · ' + link, ''].join(' | ').trim(),
    )
}
const notes = []
for (const device of devices) {
    const data = modes.map((m) => measurements[device][m])
    for (const label of ['Hover', 'Leave', 'Category', 'Search key', 'Size guide']) {
        const samples = data.map((r) => r[label])
        if (!samples.every(Boolean)) continue
        const n = [...new Set(samples.map((r) => r.n))]
        const auto = samples.at(-1)
        line(
            device,
            label,
            n.length === 1 ? 'n=' + n[0] : 'n=' + samples.map((s) => s.n).join('/'),
            samples.map((s) => s.cell),
            '100 ms',
            auto.p95 > 100 ? 'Over' : auto.observed < auto.n ? 'Estimate' : 'Within',
        )
    }
    for (const [key, label] of [
        ['scroll', 'Shop scroll'],
        ['dashboard', 'Inventory scroll'],
    ]) {
        const rows = data.map((d) => d.runs[0][key])
        line(
            device,
            label,
            '2 × 10 s',
            rows.map((pair) => pair.map((r) => r.missed60.toFixed(1) + '%').join(' / ')),
            '5%',
            rows[3].some((r) => r.missed60 > 5) ? 'Over*' : 'Within*',
        )
    }
    const bag = (d) => d.runs.map((r) => ms(r.cart.total)).join(' · ')
    line(device, 'Bag usable', 'n=3', data.map(bag), 'Report', 'Few')
    for (const [modeIndex, d] of data.entries()) {
        const runs = d.runs
        const read = (fn) => runs.map(fn).join(', ')
        notes.push(
            '**' +
                device +
                ' ' +
                modes[modeIndex] +
                '** used ' +
                read((r) => (r.actual === r.modeEnd ? r.actual : r.actual + '→' + r.modeEnd)) +
                '. Cold LCP ' +
                read((r) => ms(r.cold.lcp)) +
                ' ms, CLS ' +
                read((r) => r.cold.cls.toFixed(3)) +
                '. First-pass initial JS ' +
                runs[0].cold.js +
                ' B, images and font ' +
                runs[0].cold.media +
                ' B. Bag response ' +
                read((r) => r.cart.requests[0].bytes) +
                ' B.',
        )
    }
}
writeFileSync(
    dir + 'summary.md',
    table.join('\n').replaceAll('](glass/perf/', '](') + '\n\n' + notes.join('\n\n') + '\n',
)
const dest = 'docs/glass-performance.md'
const current = readFileSync(dest, 'utf8')
const [top, end] = current.split(/<!-- begin results -->[\s\S]*<!-- end results -->/)
assert(end)
writeFileSync(dest, top + '<!-- begin results -->\n\n' + table.join('\n') + '\n\n<!-- end results -->' + end)
