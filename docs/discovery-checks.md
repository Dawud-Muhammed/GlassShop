# Local discovery checks · 16 December 2026

Used Playwright Chromium on loopback, reduced motion and the local Vite production build. A separate PostgreSQL cluster used a private Unix socket, temporary Laravel storage, the array mailer and synthetic data. The resolved host, data directory, database name, storage and mailer were checked before writes. The browser database had 13 products including a second variant and one collection.

## Browser coverage

Checked 17 public URLs with JavaScript disabled, then enabled. Each page was resized to 390 × 844, 820 × 1180 and 1440 × 900. Checks covered the homepage, filtered search, frame index and page 2, original frame URL, canonical product and alternate SKU, collection index and detail, branch index and detail, sizing, services, About, Contact, policies and FAQ.

- Each response returned HTTP 200. Each page had one H1, its expected canonical and matching Open Graph URL, local noindex and parseable JSON-LD. The selected variant showed the same price in HTML, social metadata and the product group. The combined search, shape and sorting query showed one matching result in both modes.
- No horizontal document overflow at the three widths. No browser script errors, console errors or HTTP errors during the sweep. The owner dashboard also fit all three widths. A separate owner interaction saved a draft, confirmed it was absent for an anonymous visitor, then published it and verified the changed title in the visitor's initial HTML. A mobile owner restored a previous revision to a draft, verified the published title remained unchanged for a visitor, and discarded the draft.
- The server sends semantic Blade content in the application root. React replaces this content on mount. No additional rendering service is required.

[Initial HTML on mobile](screenshots/release-no-js-390.png) · [Catalogue on mobile](screenshots/release-discovery-frames-390.png) · [Discovery dashboard](screenshots/release-discovery-1440.png)

## Homepage timings

One navigation per row in a fresh browser context, with no CPU or network throttling. Times in milliseconds from Navigation Timing and Paint Timing. The loader was sampled 500 ms after page load and, with JavaScript enabled, after the navigation button appeared. All four HTML responses were 41,915 bytes. Script sizes sum the encoded body sizes of fetched JS resources.

| Viewport | JavaScript | First byte | DOM ready | Load | First contentful paint | Script bytes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 390 × 844 | Off | 99 | 162 | 211 | 412 | 0 |
| 390 × 844 | On | 60 | 250 | 263 | 244 | 545,449 |
| 1440 × 900 | Off | 56 | 84 | 112 | 256 | 0 |
| 1440 × 900 | On | 37 | 130 | 134 | 164 | 545,449 |

These are single local samples during development. Network compression, mobile hardware, field performance, public crawler access, domain verification, analytics and search rankings were not measured. Analytics identifiers remain configuration only. No external tracking script loads.

## Repeatable backend coverage

Run the repository's PHP suite against a verified disposable PostgreSQL target. The focused filter is `--filter DiscoveryTest`. It covers live catalogue and branch edits, metadata, crawler controls, sitemap preview and simulated production output, canonical pagination, redirections, private routes, role separation, setup privacy, stale writes, publication and authorized restoration. The six focused tests passed with 353 assertions. The production-origin simulation stays inside the test process.
