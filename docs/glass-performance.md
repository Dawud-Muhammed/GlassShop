# Interaction and loading measurements

These are local production-build lab measurements. The phone uses emulation. A physical phone, a hardware GPU, field INP and real-user p75 data remain unverified. Headless Chromium ran on a shared development machine with software rendering available. Load varied during the session. Differences include system noise and are not guarantees for another device.

## Comparison

For repeated actions, each cell gives p50 / p95 in milliseconds, using nearest rank. Counts with four values follow column order. The two scroll numbers are the first and repeat ten-second runs, in that order. The bag row lists all three observed completion times in milliseconds. A rare operation with three samples cannot establish a reliable percentile.

<!-- begin results -->

| View and action | Profile and sample count | Before | Enhanced | Lightweight | Automatic mode result | Budget | Verdict and trace |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Hover | desktop · n=300/286/279/286 | 21 / 312* | 16 / 96* | 16 / 104* | 16 / 136* | 100 ms | Over · [trace](glass/perf/auto-desktop-1.json.gz) |
| Leave | desktop · n=259/245/238/245 | 17 / 120* | 16 / 40* | 16 / 40* | 16 / 40* | 100 ms | Estimate · [trace](glass/perf/auto-desktop-1.json.gz) |
| Category | desktop · n=33 | 120 / 392 | 88 / 160 | 80 / 160 | 88 / 160 | 100 ms | Over · [trace](glass/perf/auto-desktop-1.json.gz) |
| Search key | desktop · n=72 | 88 / 384* | 48 / 136* | 64 / 232* | 40 / 232* | 100 ms | Over · [trace](glass/perf/auto-desktop-1.json.gz) |
| Size guide | desktop · n=41 | 240 / 560 | 128 / 168 | 128 / 240 | 168 / 280 | 100 ms | Over · [trace](glass/perf/auto-desktop-1.json.gz) |
| Shop scroll | desktop · 2 × 10 s | 15.2% / 14.8% | 0.2% / 0.8% | 3.2% / 0.0% | 1.2% / 0.2% | 5% | Within* · [trace](glass/perf/auto-desktop-1.json.gz) |
| Inventory scroll | desktop · 2 × 10 s | 0.0% / 0.0% | 0.0% / 0.0% | 0.0% / 4.2% | 0.0% / 0.0% | 5% | Within* · [trace](glass/perf/auto-desktop-1-staff.json.gz) |
| Bag usable | desktop · n=3 | 137 · 361 · 332 | 114 · 115 · 108 | 142 · 154 · 173 | 152 · 151 · 101 | Report | Few · [trace](glass/perf/auto-desktop-1.json.gz) |
| Category | phone · n=33 | 216 / 624 | 128 / 224 | 88 / 216 | 88 / 144 | 100 ms | Over · [trace](glass/perf/auto-phone-1.json.gz) |
| Search key | phone · n=72 | 64 / 736* | 24 / 136 | 24 / 136 | 32 / 160 | 100 ms | Over · [trace](glass/perf/auto-phone-1.json.gz) |
| Size guide | phone · n=41 | 280 / 912 | 152 / 392 | 152 / 264 | 160 / 280 | 100 ms | Over · [trace](glass/perf/auto-phone-1.json.gz) |
| Shop scroll | phone · 2 × 10 s | 17.7% / 0.0% | 6.5% / 4.8% | 4.5% / 3.0% | 4.0% / 5.7% | 5% | Over* · [trace](glass/perf/auto-phone-1.json.gz) |
| Inventory scroll | phone · 2 × 10 s | 0.0% / 0.0% | 1.7% / 3.8% | 1.5% / 0.0% | 3.2% / 0.3% | 5% | Within* · [trace](glass/perf/auto-phone-1-staff.json.gz) |
| Bag usable | phone · n=3 | 1584 · 466 · 1670 | 412 · 405 · 480 | 475 · 445 · 478 | 437 · 388 · 399 | Report | Few · [trace](glass/perf/auto-phone-1.json.gz) |

<!-- end results -->

The verdict refers to automatic mode. An asterisk marks an estimate. The [interaction data](glass/perf/interactions.csv) gives every target, event, sample count, count matched to Event Timing, individual rare samples and threshold status. The [operations data](glass/perf/operations.csv) includes each cold load, selected mode, final mode, long tasks, bytes, resource timings and scroll gaps. The [run summary](glass/perf/summary.md) shows cold LCP, CLS and button response sizes. The [frame data](glass/perf/frames.csv) includes trace event counts, listener and node counts and heap before and after 20 dialog cycles.

- Chromium Event Timing durations are matched to trusted events by type and input timestamp within 0.15 ms. The API reports durations in 8 ms increments and has a 16 ms reporting floor. Where no matching entry exists the script substitutes the observed delay to a second animation callback and marks the cell. That estimate can be shorter or longer than the displayed frame. Neither an event entry nor a callback proves the pixels changed. Focus, hover and keyboard samples include transitions on child controls. Touch-generated pointer events do not count as mouse hover.
- The shop scroll uses wheel input or CDP touch swipes. The inventory pass uses the same profile. Each ten-second run reverses direction after five seconds. The 60 Hz estimate counts gaps in animation callbacks against 600 expected callbacks. It does not measure scan-out or distinguish all partially presented frames. The accompanying traces preserve Chrome frame, presentation, dispatch, layout and paint tracks. Trace-wide counts also include startup and pauses and are unsuitable as scroll-only drop rates.
- The bag measurement begins at the actual click where available. The script observes the open native drawer after confirmation. The network columns give the resource start delay, request-to-first-byte wait and transfer from browser Resource Timing. TTFB includes transport, request processing and any framework redirects. It is not isolated PHP CPU time. Separate [staff measurements](glass/coverage/large/timings.md) record server work in the disposable fixture. [Recovery checks](glass-upload.md) cover checkout interruption, payment proof retry and duplicate protection.
- The lab interaction column gives the longest reported event with a nonzero interaction ID per pass. This is a diagnostic of the exercised inputs. Field goals remain LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.10 at p75 by device group. The CLS column conservatively sums layout shifts without recent input. It is not a field session-window calculation.
- The first pass for each profile has tracing enabled, the next two repeat the same actions without trace overhead. Each pass starts with a fresh browser context and cold cache, then repeats category changes, search, deletion and dialogs. A session begins on the same seeded 12 listings. Each anonymous browser uses its own favorites and bag. The [larger workspace](glass/coverage/large/index.md) also exercises 132 products, 127 orders, multiple branches and populated reports.

## What changed

The default campaign uses a matching high-priority image and no animation dependency on its initial path. The former portrait animation is a separate dynamic import for shops using that layout. Workspace tools and 3D assets are loaded on demand. The product viewer keeps the picture visible until a customer requests 3D. Native image boxes reserve space. Grid rims have no backdrop filters or per-item WebGL renderers.

Local search uses a grouped index, renders at most 24 products on one page and publishes the URL after the matching result commits. Multi-field filters test one SKU at a time. The server still supplies the published searchable catalogue for instant local matching, so the initial HTML and index grow with total published SKUs. The branch and stock query loads locations for a set of listings at once. Bag and favorite partial reloads skip rebuilding the catalogue and its public metadata. The same server validation protects prices, stock, account scope and financial actions.

The first enhanced run had a serious software-renderer stall. The first category clicks on desktop took 1,216, 1,792 and 2,000 ms in Event Timing. See the [original enhanced trace](glass/first-pass/enhanced-desktop-1.json.gz) and [phone trace](glass/first-pass/enhanced-phone-1.json.gz). The updated renderer prepares the actual shader on a detached canvas before the lens becomes available. Controls stay visible and interactive. Slow automatic rendering falls back for the session. See the [implementation and teardown tests](glass-library.md). The resting design is shared. A [moving lens](glass/renderer/moving.png) and [resting control](glass/renderer/resting.png) demonstrate the difference more clearly than a static full-page capture.

## Why we repeated the measurements

The [first comparison after shader preparation](glass/contended/summary.md) includes three enhanced trials that fell back during the session. Desktop pass 3 and phone passes 1 and 2 ended in lightweight mode with a GPU timeout. The [first phone trace](glass/contended/enhanced-phone-1.json.gz) includes a 7,616 ms category interaction and no confirmed lens movement. Host pressure was high. These results matter for the safety decision. They cannot demonstrate sustained enhanced performance. The enhanced column above uses three full passes per profile with visible lens movement. The [per-pass data](glass/perf/operations.csv) records the actual initial and final renderer, reason and movement count. An unbroken sequence of lens movement counts once.

The [earlier phone results](glass/layout/interactions.csv) showed a size guide regression in automatic mode, from 912 to 1,072 ms p95. The outliers were concentrated in the traced pass. A second full run of the [frozen shop](glass/repeat/before-phone-1.json.gz) and the [redesign](glass/repeat/auto-phone-1.json.gz) gave 256 and 192 ms for the second slowest of 21 openings respectively. The same slowdown did not repeat. However, median layout work inside the click dispatch grew from about 3 to 40 ms. This is the sum of main-thread Layout durations inside each click, matching dispatches in order to the recorded inputs.

We isolated CSS subtree skipping on four fresh 390 px loads at 4× CPU slowdown. With six guide taps per load, the [layout samples](glass/layout/dialog-layout.txt) show a 16 ms median for automatic visibility and 6.5 ms for normal visibility. Each triple gives the deltas in Chromium's LayoutDuration, RecalcStyleDuration and TaskDuration counters in milliseconds from immediately before the tap to detecting the open guide. Those counters overlap. They cannot measure a presented frame. The final rule uses subtree skipping only for fine pointers with hover. Touch keeps fixed media dimensions and native lazy loading. All three phone modes were measured again. The desktop rule stayed unchanged.

On the final touch build, [one forced phone pass](glass/repeat/mixed-enhanced-phone-2.json) rendered the lens and later switched to lightweight mode. Its bag opened in 459 ms. The [repeat of that pass](glass/perf/enhanced-phone-2.json) stayed enhanced and opened the bag in 405 ms. The enhanced column includes only runs that sustained the requested effect. It measures the cost when active and cannot predict the likelihood of fallback. All automatic runs are included regardless of the selected mode.

The [p95 change log](glass/perf/changes.csv) flags increases of at least 16 ms and more than 10% versus the original and lists the first input in each pass. None of the final repeated interaction groups crossed both regression thresholds. Several exceeded the absolute acceptance budgets. System load varied, so these numbers alone cannot establish causation.

## Acceptance results

- **Automatic rendering stayed lightweight on both profiles.** On desktop, two preparations exceeded their time allowance and the third could not use the required graphics capabilities. All three phone runs chose the constrained path before importing the renderer. The phone transferred 524,275 bytes of JavaScript compared with 545,422 on the old build. The desktop capability check loaded the optional renderer when the selector approached the viewport, bringing JavaScript measured at the cold checkpoint to 636,338 bytes. Initial image and font bytes dropped from 286,734 to 208,794 on desktop and from 218,160 to 161,094 on phone.
- **The bag drawer updated with less data.** Each automatic bag update returned 1,560 bytes compared with 18,655 before, a reduction of 91.6%. Three complete updates took 152, 151 and 101 ms on desktop and 437, 388 and 399 ms on the phone. Larger bags and product galleries increase this payload. The sample count is too low for a percentile.
- **The guide regression cleared on the new phone build.** Median layout time during the [21 traced guide clicks](glass/perf/auto-phone-1.json.gz) fell to 7 ms. Across all 41 phone openings, p95 was 280 ms against 912 ms before the redesign and 1,072 ms in the intermediate run. Pressing Escape took 216 ms at p95. Both still miss 100 ms. The phone category p95 improved from 624 to 144 ms. The search keydown measurement fell from 736 to 160 ms. The subsequent input event measured 64 ms at p95. Both event types are included in the CSV.
- **Automatic mode still missed some budgets.** Desktop category p95 improved from 392 to 160 ms, the size guide from 560 to 280 ms, and the search key estimate from 384 to 232 ms. The desktop hover estimate was 136 ms at p95. Phone shop scroll missed 4.0% and 5.7% of the 60 Hz callback intervals. Desktop shop scroll and both inventory runs per device were within 5% by this estimate. These values and the [staff](glass/coverage/large/timings.md) and [proof upload](glass-upload.md) measurements leave performance acceptance open.
- Automatic cold LCP was 200–408 ms on desktop and 524–792 ms on the phone. The sampled CLS sum was zero for each. In the automatic traces, node and listener counts stayed constant between the first and twenty-first guide closes. The lab still saw long tasks. The trace data cannot attribute every task to a specific script, establish zero glass-related stalls on every GPU or certify real-world interactions. This is why the enhanced path is conditional and users retain the same working controls when it drops out.

## Repeat locally

Use the configured checkout with a production build, no Vite hot file, uncached Laravel configuration and a compatible local Chromium binary. Run each suite separately to limit competition for CPU and memory. The script checks its effective database, PostgreSQL data directory, private storage and mail settings before seeding. No production runtime instrumentation is installed.

```bash
npm run build
export CHROME="$HOME/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
GLASS_PORT=8110 bash scripts/glass-performance.sh enhanced light auto
node scripts/glass-report.mjs
GLASS_PORT=8110 bash scripts/glass-performance.sh journey
```

The initial benchmark used `GLASS_BUILD=/path/to/frozen-checkout GLASS_PORT=8111 bash scripts/glass-performance.sh before`, with the pre-edit source and compiled assets isolated from the working database. The original checkout had local changes. The archived measurements are the comparison baseline. Do not substitute a new build or a clean Git checkout for that source. Use `GLASS_OUTPUT=/tmp/glass-rerun` to keep a new pass separate from the evidence here.

Desktop uses 1440 × 900, native CPU and loopback transport. The phone profile uses 390 × 844, touch, 4× CPU slowdown, 80 ms latency, 10 Mbps download and 3 Mbps upload. Both run at device scale 1. The [extra journey](glass/journey/actions.json) uses 1024 px, 360 px with 180 ms latency and slower throughput, and 720 CSS pixels at scale 2 with an additional magnification check. It covers a first search, rapid SKU input, deletion, filter combinations, browser history, comparisons, keyboard focus, drawer quantity writes and a repeated click.

### Local trace files

Open decompressed JSON in a local DevTools Performance panel. The files retain timing and event types without URLs, cookies, form values or screenshots of private data. A separate local screenshot set uses only synthetic records.

- Desktop [before](glass/perf/before-desktop-1.json.gz), [enhanced](glass/perf/enhanced-desktop-1.json.gz), [light](glass/perf/light-desktop-1.json.gz), [automatic](glass/perf/auto-desktop-1.json.gz) and [inventory](glass/perf/auto-desktop-1-staff.json.gz).
- Phone [before](glass/perf/before-phone-1.json.gz), [enhanced](glass/perf/enhanced-phone-1.json.gz), [light](glass/perf/light-phone-1.json.gz), [automatic](glass/perf/auto-phone-1.json.gz) and [inventory](glass/perf/auto-phone-1-staff.json.gz).
