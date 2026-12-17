# Local release checks · 16 December 2026

## Visual comparison

The supplied Orbit image was the design reference only. The sample catalogue has no Orbit photograph. The matching fixture uses the existing round Zema artwork with three synthetic sizes. Size 51 has one illustration and no gallery dots. Size 49 exercises three test images, navigation and a different price. No test catalogue data is installed by the launcher.

| View | Original | Updated |
| --- | --- | --- |
| Catalogue card | [Original tile](screenshots/release-before-card.png) | [Reference width](screenshots/release-card-1122.png) · [Desktop](screenshots/release-card-1440.png) · [Tablet](screenshots/release-card-820.png) · [Phone](screenshots/release-card-390.png) |
| Orbit fixture | Supplied PNG | [Reference width](screenshots/release-orbit-1122.png) · [Desktop](screenshots/release-orbit-1440.png) · [Tablet](screenshots/release-orbit-820.png) · [Phone](screenshots/release-orbit-390.png) · [Narrow phone](screenshots/release-orbit-320.png) |
| Campaign | [Desktop](screenshots/release-before-1440.png) · [Tablet](screenshots/release-before-820.png) · [Phone](screenshots/release-before-390.png) | [Desktop](screenshots/release-after-1440.png) · [Tablet](screenshots/release-after-820.png) · [Phone](screenshots/release-after-390.png) |
| Sizing | [Desktop](screenshots/release-before-fit-1440.png) · [Tablet](screenshots/release-before-fit-820.png) · [Phone](screenshots/release-before-fit-390.png) | [Desktop](screenshots/release-after-fit-1440.png) · [Tablet](screenshots/release-after-fit-820.png) · [Phone](screenshots/release-after-fit-390.png) |
| Owner | | [Desktop](screenshots/release-admin-1440.png) · [Tablet](screenshots/release-admin-820.png) · [Phone](screenshots/release-admin-390.png) |
| Customer | | [Mobile checkout](screenshots/release-mobile-checkout.png) · [Mobile quote](screenshots/release-mobile-quote.png) |

The [starting measurements](screenshots/release-before.json) and [final measurements](screenshots/release-after.json) match at all three widths. The original historical regression check also passed with Chromium headless shell. The woman, text and ring retained their existing 25% reduction. The assembly was absent and the measured gap below the size guide was zero.

## What the checks cover

- Compare the [64 starting routes](routes-before.md) with the [84 final route definitions](routes-after.md). Public pages are rendered in the initial HTML and replaced by the interactive application. See [discovery, raw HTML and timing checks](discovery-checks.md).
- The [staff checks](role-checks.md) include five single-role logins, branch access, dialogs, dashboard links, onboarding and settings previews. The browser integration run uses a synthetic owner, customers, staff, Mailpit and separate PostgreSQL and storage directories. No operational payments, private records or real emails were involved.
- The PHP suite checks branch and customer authorization, duplicate submissions, order changes, transfers, stock holds and handovers, prescription and evidence separation, reversals, reporting and CSV, settings history and search publication. Regional cases cover the Ethiopian, UK and UAE formats, invoice and receipt HTML, English mail, numbers and payment exports. Precision and daylight-saving cases are separate tests.
- For commands and counts see [the release entry](../PROGRESS.md#storefront-and-international-settings-release). The checks are local Chromium and application tests. Physical devices, printers, every possible permission combination and public-service verification are outside this evidence.

## Existing records and operating limits

The completed migrations and their guards stay in place. Startup requires no schema changes. The original database, migration history and backups were excluded from testing. Counts of 125 application constraints and 94 indexes came from an isolated fresh installation.

- Existing local timestamps keep their original interpretation. A separate conversion would be needed to store that history as UTC. Fresh installations use UTC and display the selected branch time.
- New orders snapshot their issued terms and retain versioned branding. Missing facts from older records cannot be reconstructed safely. A closed order without a previously recorded payment destination needs manual reconciliation. Stock reports show the stable variant ID and current SKU. To preserve the exact SKU text at each future movement independently of later edits, a separate nullable SKU snapshot on stock movements would be needed.
- Domain ownership, DNS, TLS, sender authentication, live crawlers and analytics require external configuration. Analytics remains disconnected locally.
