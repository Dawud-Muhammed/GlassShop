# Checkout recovery and payment proof upload

Both simulated shoppers recovered without duplicate orders, reservations or payment submissions. The desktop pending state appeared within the 100 ms target by the frame estimate. **All four phone estimates exceeded 100 ms in the first run.** A repeat with fresh shoppers measured 36.3–64.9 ms for those actions. Each row has one sample per run, so p50 and p95 remain unverified.

## Reproduce locally

Use an existing production build with no hot file or cached Laravel configuration. Close other automation, wait for background builds and performance suites to finish, and leave loopback ports 8119 and 8120 free. Use the same browser, power settings and hardware for comparisons. Run from the project root.

```bash
export CHROME="$HOME/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
scripts/glass-upload.sh
```

Set `CHROME` to a local Playwright-compatible Chromium binary if installed elsewhere. Set `PG_BIN` to the PostgreSQL binary directory if needed. The script uses the current compiled assets and checks the build manifest, so rebuild first if the application source has changed. For a repeat run, use the identical command after the first invocation exits. Compare individual estimates and note the browser version printed by the runner. Keep any slower results alongside faster repeats.

The script creates a temporary PostgreSQL cluster with TCP disabled. It verifies the resolved test environment, database name, PostgreSQL data directory, socket and storage paths, mail driver and queue before migration and again during checks. It uses sample records, a temporary app key, private storage, array mail and a database queue with no worker. The local proxy streams requests to the disposable PHP server. It keeps byte counts and timings only. The runner tears down the server, database and files on exit.

## What the browser exercised

1. Each synthetic shopper signs in, adds one frame and reaches checkout. Three phone digits keep review disabled. Correcting the number enables review.
2. The browser double-clicks on desktop or taps twice on the phone. The proxy drops the checkout response after the server commits. The runner verifies exactly one order, one line and one reserved unit. Retrying from the same review screen returns to that order without another reservation.
3. A separate staff session accepts the order. The shopper attaches a synthetic PDF of about 512 KiB. The proxy cuts the connection after receiving at least 96 KiB of the multipart request and before the entire file arrives. The browser shows a connection error. The receipt input retains its file size and the transaction reference stays unchanged. No payment row or private proof file exists for that interrupted attempt.
4. Retrying submits the proof once. The shopper sees the submitted status and one proof link. The runner verifies one submitted payment per order, one private evidence file per submission and zero credited funds. At each attempt two rapid inputs produce one POST.

## Observed timings

Chromium headless shell 159.0.8154.6 on December 16, 2026. Desktop was 1440 × 900 over loopback. The 390 × 844 touch profile used 4× CPU throttling with 80 ms latency, 10 Mbit/s download and 3 Mbit/s upload during submissions. The phone profile is emulated. No live transactions or real customer files were used.

| Profile | Attempt | Pending estimate (ms) | Request start (ms) | PHP response wait (ms) | Response transfer (ms) | Result estimate (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Desktop | Checkout response lost | 30.2 | 10.3 | 251.8 | — | 306.0 |
| Desktop | Checkout retry | 24.3 | 7.6 | 80.8 | 2.9 | 507.9 |
| Desktop | Proof interrupted | 34.5 | 7.1 | — | — | 85.8 |
| Desktop | Proof retry | 40.6 | 19.8 | 307.4 | 12.6 | 618.0 |
| Phone | Checkout response lost | 184.1 | 77.6 | 158.7 | — | 427.8 |
| Phone | Checkout retry | 149.7 | 70.4 | 83.4 | 6.9 | 1058.2 |
| Phone | Proof interrupted | 125.3 | 63.1 | — | — | 457.2 |
| Phone | Proof retry | 213.5 | 136.7 | 346.3 | 9.7 | 2305.8 |

The first trusted pointer down starts the clock. The pending estimate uses two animation-frame callbacks after the form reports busy and the submit button becomes disabled. The result estimate uses the same method after an interruption notice with an unlocked form or the transition to the updated order. These callbacks estimate visual response and cannot establish exact frame presentation. The interrupted desktop upload ended before a progress element appeared. Both retries showed progress.

Browser Resource Timing provides the request initiation delay and final response transfer time, including the final page response when redirected. The proxy separately times the interval from finishing the upstream POST body to receiving PHP response headers. It includes loopback overhead. A dash means the interruption prevented that measurement. The intervals overlap and exclude some redirect, upload and browser work. Use the result column for the end-to-end estimate.


## Final repeat

The [recorded results](glass/upload-results.txt) used the same profiles, browser and isolated proxy. Each shopper ended with one order, one reservation and one submitted proof. No funds were credited. Desktop and phone feedback estimates were within 100 ms in this run. The phone still took about 1.7 seconds for the full proof retry.

| Profile | Attempt | Pending estimate (ms) | Request start (ms) | PHP response wait (ms) | Response transfer (ms) | Result estimate (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Desktop | Checkout response lost | 29.3 | 4.3 | 67.9 | — | 96.2 |
| Desktop | Checkout retry | 29.7 | 2.5 | 23.9 | 1.1 | 114.7 |
| Desktop | Proof interrupted | 31.0 | 4.9 | — | — | 47.2 |
| Desktop | Proof retry | 28.4 | 2.9 | 126.6 | 1.3 | 194.9 |
| Phone | Checkout response lost | 64.9 | 36.0 | 60.6 | — | 133.6 |
| Phone | Checkout retry | 44.4 | 19.5 | 26.9 | 5.9 | 1,184.2 |
| Phone | Proof interrupted | 48.1 | 25.5 | — | — | 406.1 |
| Phone | Proof retry | 36.3 | 19.2 | 56.6 | 6.9 | 1,694.7 |
