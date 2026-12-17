# White storefront release checks

The current checkout was audited and modified in place. The new archive supplied a 312-line master brief and one 801 × 1962 reference. The design and workflow inventory follow those references. Existing routes, authorizations, model relationships and historical data remain authoritative.

## Before and after

- [Original storefront](glass/before.png) and [earlier routes](glass/coverage/before/index.md)
- Full white homepage in [enhanced mode](glass/home-enhanced.png) and [lightweight mode](glass/home-light.png), plus [tablet](glass/home-768.png) and [phone](glass/home-390.png)
- [Moving category selector](glass/renderer/moving.png), [resting selector](glass/renderer/resting.png), [library notes](glass-library.md) and [fallback evidence](glass/renderer/checks.json)
- [Product](glass/coverage/after/product-1440.jpg), [phone Quick view](glass/coverage/after/quick-view-390.jpg), [bag](glass/coverage/after/bag-1440.jpg), [checkout](glass/coverage/after/checkout-1440.jpg) and [review](glass/coverage/after/checkout-review-1440.jpg)
- [Customer orders](glass/coverage/after/customer-active-1440.jpg), [account](glass/coverage/after/customer-dashboard-1440.jpg), [receipt](glass/coverage/after/receipt-1440.jpg), [payment review](glass/coverage/after/payment-queue-1440.jpg), [inventory](glass/coverage/after/inventory-1440.jpg), [owner overview](glass/coverage/after/owner-dashboard-1440.jpg) and [business settings](glass/coverage/after/settings-1440.jpg)
- [Complete route inventory and access notes](glass-coverage.md), [all captured states](glass/coverage/after/index.md), [large fixture](glass/coverage/large/index.md), [timing comparison](glass-performance.md), [staff timings](glass/coverage/large/timings.md), [checkout recovery](glass-upload.md) and [additional journey results](glass/journey/actions.json)

### What the visuals represent

The desktop views measure 1440 × 3563 pixels. Both the [enhanced](glass/home-enhanced.json) and [lightweight](glass/home-light.json) captures contain twelve cards. Chromium skipped offscreen images on the initial full-page snapshot. The final capture scrolled the [last row](glass/home-last-row-enhanced.jpg) into view at 1440 × 900, checked the [lightweight row](glass/home-last-row-light.jpg) too, then used a 2250 px high viewport to include all artwork without changing the page height or CSS. Timing measurements used the original 900 px viewport height.

The reference did not include a standalone photo or a product photo pack. The built-in image generation tool adapted the approved desktop and phone compositions into the [new studio assets](hero-artwork.md). The people, lighting, display blocks and frames differ slightly from the sample. Navigation, copy, CTA, collection controls, cards and footer are live elements. The sample shop has 12 products. It uses data-driven fallback illustrations when a SKU lacks photos. Merchant photographs and selected media take precedence. The visual reference stays outside the app.

A merchant's published name, logo, custom hero image, copy, type preference, and saved colors take precedence over the new defaults. In **Settings**, use the business-wide identity and storefront controls, **Preview** the draft at desktop and phone sizes, and compare email and print. The reference uses brand color `#101DC4`, action color `#CC0B40` and DM Sans. A custom portrait retains its former layout. Clear that override to use the studio scene. **Save draft** keeps the change private. A publisher can use **Save storefront** and confirm the reviewed settings. **History** preserves earlier revisions. These optional changes were not applied to any existing business.

## Protected state

- [x] The pre-edit and final sets each contain 52 migration files. Every path and SHA-256 digest matches the [pre-edit manifest](glass/migrations.sha256). No migrations, backfills, schema definitions, database history or transaction guards were edited. The brief's constraint and index counts are owner-supplied reference figures. The existing database was never queried to recount them.
- [x] Regression suites use private Unix sockets, throwaway PostgreSQL data directories, isolated storage, synthetic identities and local-only mail. The scripts check the resolved server and database before writes. Payment and prescription tests use generated samples. Nothing was sent to real customers or payment providers.
- [x] The working database, backups and merchant files were left in place. All changes are local. No commits, pushes or deployments were performed.

## Coverage checklist

| Brief | What was implemented or verified |
| --- | --- |
| 1 | Existing models and migrations preserved. Query and visibility tests cover live variants, hidden choices, branch availability and partial bag responses. |
| 2 | Deferred renderer and 3D code, static grids, reduced effects, request feedback, scoped queries, burst-only frame monitor and a repeatable benchmark. See the timing report for acceptance misses. |
| 3 | Responsive studio composition and aligned white navigation, collection and footer. Search, category, eight facets, chips, empty state, mobile Apply, Back, pagination, comparison, saved items, gallery, size guide and live bag. |
| 4 | Shared styles, desktop staff rail, phone drawer, branch scope, command palette, role-aware tools, confirmations, error recovery, upload feedback, private setup, HTTP errors, emails and printable documents. |
| 5 | Optical CMS draft, live preview, GLB, no-WebGL fallback, photo variants, editing, archive and private media. Checked unavailable and sold-out choices, failure handling and a gallery swipe. |
| 6–7 | English-only interface, country presets, time zones, exact currency formatting, protected setup, saved drafts, two-editor conflicts, branch inheritance, historical terms, permission checks and restore. |
| 8 | Account creation from a bag, Mailpit invitation, activation, password reset, session revocation, suspension and cross-branch access. |
| 9 | Competing checkouts, quotes, prescriptions, payment proof, rejection and retry, verification, handover, refunds and returns. No new financial state machine or change to allowed transitions. |
| 10 | Reservation and release, transfer and receipt, movements, shortage handling, dashboard links, activity, reports, filtered CSV totals and cost permissions. |
| 11 | Initial public HTML, crawlable links, public media, SKU metadata, JSON-LD, canonical links, sitemap, redirects and indexing exclusions. Public-domain checks remain outside local testing. |
| 12 | Local evidence, repeatable checks and limitations below. |

## Test results

| Check | Outcome |
| --- | --- |
| Laravel and PostgreSQL | [89 passed with 2,902 assertions](glass/php-tests.txt), including the original scenarios and new publication, partial-visit, stale-price recovery, pickup preference, initial product selection and setup privacy assertions. |
| Frontend | [25 passed across six test files](glass/unit-tests.txt), covering region formatting, catalogue options, filters, tabs, GPU scheduling and fallback. |
| Build and static checks | TypeScript, production Vite build, ESLint, PHP Pint, scoped Prettier and Git whitespace checks passed. Registry source keeps upstream formatting. |
| End-to-end | [Browser and homepage checks](glass/browser-tests.txt) passed against the final build. These included two concurrent checkouts for one unit, reservation replay, a revised quote through repayment, invitations, password reset, access revocation, GLB presentation and fallback, sold-out variant links, favorites and a live bag update. |
| Routes | 84 definitions and 165 screen states. 65 baseline images, 492 after images and six extra large-fixture images. The matrix found no page-width overflow or broken image after fixes. |
| Renderer | 14/14 browser scenarios passed. Real lens drawing was verified in forced mode with software rendering available. The automatic desktop and mobile cases chose lightweight controls. After 20 navigation cycles a single active WebGL context and 2D target remained. DOM nodes and listeners stayed at 2,835 and 571. JS heap rose from 5.98 to 7.46 MB, with 0.08 MB growth over the last ten cycles. There were zero settled draws or animation callbacks in the one-second idle check. |
| Shopping | [Additional journeys](glass/journey/actions.json) passed on the 360 px touch, 1024 px and 720 px high-density profiles. Back, comparison restoration, combined filters, keyboard, live quantity changes, one write from a double click and magnification were checked. [Quick view](glass/journey/price-review.jpg) refreshed a rejected price from 3,200 to 3,250 ETB and retained the pickup branch after a single confirmed retry. |
| Staff performance | Three [114-operation runs](glass-coverage.md#larger-workspace) passed their functional assertions. Final stock filter response estimates reached 45 ms p95 on desktop and 88 ms on phone. Initial draft saves still missed 100 ms. |
| Remaining performance evidence | See the [full timing report](glass-performance.md) and the [upload and recovery report](glass-upload.md). |

## Reproduce

Use the configured checkout. These tests create separate fixtures. Run each browser suite separately for meaningful performance numbers. The end-to-end suite needs the Mailpit executable and free loopback ports 8093, 8113 and 1113. During the recorded run, port 8113 was occupied. The fixture used 8203 for the Mailpit web interface. Application and SMTP ports and all assertions were unchanged.

```bash
sha256sum -c docs/glass/migrations.sha256
diff -u docs/glass/migrations.sha256 <(sha256sum database/migrations/*)
npm run build
npm run lint
npm test
bash scripts/php-tests.sh
export CHROME="$HOME/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
bash scripts/browser-tests.sh
```

For the showroom-specific measurements, run `GLASS_PORT=8108 bash scripts/glass-performance.sh preview` in another local shell. With that isolated preview active, run `SHOP_URL=http://127.0.0.1:8108 CHROME="$CHROME" node scripts/homepage.mjs showroom`. This writes screenshots under `docs/screenshots`. The verification here used a temporary output directory containing copies of the two previous JSON measurements so existing screenshots stayed intact. The [library](glass-library.md), [route](glass-coverage.md), [performance](glass-performance.md) and [upload](glass-upload.md) reports give the other commands.

For ordinary local use, run `npm run build` and `bash run-local.sh` from the project root, then open [the shop](http://127.0.0.1:8000). No database upgrade is involved.

## Scope and limits

- [Performance acceptance](glass-performance.md) remains open. Automatic mode selected lightweight rendering on both test profiles. Category and guide p95 improved but missed 100 ms. Desktop hover, search keydown and the second phone storefront scroll also missed their targets. Samples for rare operations cannot support percentile claims.

- See [the route inventory](glass-coverage.md#scope-limits) for features without a separate screen or backend in this checkout. Examples include an appointment calendar, point-of-sale register, address book and background export center. The checkout's actual public search is a live product filter. The inventory and CMS use existing business actions.
- The design uses the registry GlassTabs and a shared animated lens where supported. Real inputs, selects, action buttons and dialogs use native semantics with lightweight glass styling. The rest state looks the same on both paths. See the moving-lens evidence for rendered pixels.
- The checkout has no field timing service. Physical phones, hardware graphics, external search verification, real email deliverability and the complete WCAG 2.2 AA audit are unverified. These checks cover representative interactions, roles, permissions, failures and form states. They cannot certify every device, permission permutation or real-world operation.
