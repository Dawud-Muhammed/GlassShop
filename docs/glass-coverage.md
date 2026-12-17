# GlassShop route and workflow coverage

[Before screenshots](glass/coverage/before/index.md) · [After screenshots and keyboard samples](glass/coverage/after/index.md) · [Workspace timings](glass/coverage/large/timings.md) · [Speed results](glass-performance.md) · [Upload retry evidence](glass-upload.md)

The [route export and browser checks](glass/coverage/after/coverage.json) cover 84 Laravel route definitions. Route numbers below count from one in that file. They map to 20 Inertia page modules, the shared shell, server-rendered previews, order documents, email and errors. A route can have several screens. Some routes only process data or return files. The inventory distinguishes these from pages a visitor can open.

The first screenshot set contains 65 images of 21 shared views before the refresh. The second contains 492 images of 165 states with the same 12 visible products and seven synthetic orders. It uses separate customer, staff and owner sessions. Each row links to representative phone and desktop evidence. The [full state index](glass/coverage/after/index.md) adds tablet screenshots and individual Tab interaction times. An em dash marks a missing sample or an inapplicable breakpoint. One focus sample cannot establish a percentile.

[Enhanced home](glass/home-enhanced.png) · [Lightweight home](glass/home-light.png) · [Bag](glass/coverage/after/bag-1440.jpg) · [Checkout](glass/coverage/after/checkout-1440.jpg) · [Customer home](glass/coverage/after/customer-dashboard-1440.jpg) · [Inventory](glass/coverage/after/inventory-1440.jpg)

## Screens

Staff access depends on the [permission catalogue](../app/Shop/Access.php) and active [branch grants](../database/seeders/PermissionSeeder.php). Template names describe the synthetic users. Custom roles may differ. Unless a combined scope is named, desk writes require a permitted active branch. Combined reports are read-only. Customer access means the signed-in account owns the resource, even when another account shares a name or phone.

| Route or view | Who and where | Important states and shared UI | Phone and desktop evidence |
| --- | --- | --- | --- |
| 1 · Store at `/` | Public | Header, footer, campaign, collection tabs, live results, sort, filters, pagination and empty results. Size guide, quick view, compare and favorites use the product controls. | [Filter drawer](glass/coverage/after/filters-390.jpg) · [Full storefront](glass/coverage/after/home-1440.jpg) |
| 84 · Information at `/frames`, `/collections` and `/branches` | Public | Listing and list navigation, frame cards, pickup information | [Frames](glass/coverage/after/frames-390.jpg) · [Branches](glass/coverage/after/branches-1440.jpg) |
| 46, 49 · `/branches/{branch}` and `/collections/{slug}` | Public, active or published entries | Branch overrides, hours and contacts, collections and product links | [Branch](glass/coverage/after/branch-390.jpg) · [Collection](glass/coverage/after/collection-1440.jpg) |
| 84 · `/about`, `/contact`, `/sizing`, `/services`, `/policies`, `/faq` | Public | Guide layout, measurement labels, pickup, lens choices, policy text and FAQ disclosures | [Measurements](glass/coverage/after/sizing-390.jpg) · [FAQ](glass/coverage/after/faq-1440.jpg) |
| 52, 65 · Product at `/frames/{frame}` and `/products/{slug}` | Public, published variants | Selected frame, finish and fit, size guide, zoom, optional model, missing media and retry | [Gallery](glass/coverage/after/gallery-full-390.jpg) · [Product](glass/coverage/after/product-1440.jpg) |
| 71 · Saved at `/saved` | Visitor session or customer account | Empty list and saved card after direct navigation | [Saved](glass/coverage/after/saved-390.jpg) · [Empty](glass/coverage/after/saved-empty-1440.jpg) |
| 43 · Bag at `/bag` and mini-bag | Guest or customer, eligible branch | Empty and populated summary, item changes and sign-in gate | [Drawer](glass/coverage/after/mini-bag-390.jpg) · [Bag](glass/coverage/after/bag-1440.jpg) |
| 48 · Checkout at `/checkout` | Customer, selected pickup or delivery branch | Item review, lens, manual prescription or private file, PD guide, contact, delivery, terms, confirmation and retry | [Lenses](glass/coverage/after/checkout-lenses-390.jpg) · [Review](glass/coverage/after/checkout-review-1440.jpg) |
| 53, 66, 80 · Account at `/login`, `/register`, `/staff/login` | Signed out, separate staff form | Shared credentials, account drawer, footer, password visibility, registration and staff gate | [Register](glass/coverage/after/register-390.jpg) · [Staff](glass/coverage/after/staff-login-1440.jpg) |
| 50, 68, 78 · AccessLink at `/forgot-password`, `/reset-password` and `/staff/activate` | Intended recipient, valid link required to finish | Recovery, reset and invitation links from email. Invalid and expired credentials are tested server-side. | [Reset](glass/coverage/after/reset-390.jpg) · [Activation](glass/coverage/after/staff-activate-1440.jpg) |
| 2 · Profile at `/account` | Own customer or staff account | Contact, email verification, password and session controls | [Customer](glass/coverage/after/customer-dashboard-390.jpg) · [Staff](glass/coverage/after/staff-account-1440.jpg) |
| 56 · Notifications at `/notifications` | Recipient and current staff grant | Inbox, read controls and links back to the permitted order or desk | [Customer](glass/coverage/after/messages-390.jpg) · [Staff](glass/coverage/after/staff-messages-1440.jpg) |
| 59 · Orders at `/orders` | Customer only | Active, past, empty, individual order query, timeline, quote, proof, correction, ready code, cancellation and refund dialogs | [Timeline](glass/coverage/after/timeline-390.jpg) · [Correction](glass/coverage/after/proof-error-1440.jpg) |
| 61, 63 · `/orders/{order}/invoice` and `/orders/{order}/receipts/{id}` | Customer or authorized staff for the order branch | Printable Blade document, original facts, verified receipt and print control | [Receipt](glass/coverage/after/receipt-390.jpg) · [Invoice](glass/coverage/after/invoice-1440.jpg) |
| 6 · Admin at `/admin` | Owner, branch manager, sales assistant, cashier, inventory manager and optician | Desk navigation, drawer, branch picker, quick navigation, board and scoped metric links. Combined performance view for authorized accounts. | [Drawer](glass/coverage/after/desk-menu-390.jpg) · [Owner](glass/coverage/after/owner-dashboard-1440.jpg) |
| 13, 21 · Directory at `/admin/activity` and `/admin/customers` | Branch audit or customer view. Linked orders require order access too. | Search, paged records, activity history, scoped customer orders and filter removal | [Customers](glass/coverage/after/customers-390.jpg) · [Activity](glass/coverage/after/activity-1440.jpg) |
| 28 · Orders at `/admin/orders` | Branch orders, separate payment, optical, refund and handover grants | Review queue, estimate, proof verification, optical review, fitting or correction, preparation, handover, refunds, inspection and correction forms | [Optical](glass/coverage/after/optical-queue-390.jpg) · [Payment](glass/coverage/after/payment-queue-1440.jpg) |
| 26 · Inventory at `/admin/inventory` | Branch stock readers and authorized writers | Paged stock, supplier, counts, receive, damage, adjustment, correction, transfer, shortage and movement history | [Transfer](glass/coverage/after/stock-transfer-390.jpg) · [Stock](glass/coverage/after/inventory-1440.jpg) |
| 15, 18 · Catalog at `/admin/catalog` and `/admin/catalog/preview/{frame}` | Branch product permissions with independent cost, edit, media and publication grants | Search, new and edit query states, fields, variants, gallery, draft preview and publication controls | [Edit](glass/coverage/after/catalog-edit-390.jpg) · [Preview](glass/coverage/after/catalog-preview-1440.jpg) |
| 7 · Access at `/admin/access` | Authorized staff, role or branch administrators | Invitations, member summary, reassignment, roles, branches, access history and lifecycle actions | [Invite](glass/coverage/after/invite-390.jpg) · [Role](glass/coverage/after/role-edit-1440.jpg) |
| 30 · PaymentSettings at `/admin/payments` | Owner for selected branch | Account destination, QR file, activation, deactivation and payment window | [Destinations](glass/coverage/after/payments-390.jpg) · [Terms](glass/coverage/after/payments-1440.jpg) |
| 32 · Reports at `/admin/reports` | Authorized branch or consolidated read scope. Cost, payment, activity and export grants checked separately. | Sales, orders, products, branches, payments, outstanding, refunds, stock, valuation, low stock, movements and activity. Shared filters, totals, pagination and CSV. | [Orders](glass/coverage/after/report-orders-390.jpg) · [Movements](glass/coverage/after/report-movements-1440.jpg) |
| 34 · ShopSettings at `/admin/settings` | Owner setup and authorized editors. Central, branch, finance, publish and restore rights differ. | Private setup steps 1–7, brand and regional controls, branch inheritance, draft, preview, publication, revision and restore | [Setup](glass/coverage/after/setup-1-390.jpg) · [Business settings](glass/coverage/after/settings-1440.jpg) |
| 22 · Discovery at `/admin/discovery` | Branch SEO view, manage, publish and analytics permissions | Health, public questions, crawl controls, redirects, verification, history and preview | [Editor](glass/coverage/after/discovery-390.jpg) · [Checks](glass/coverage/after/seo-published-1440.jpg) |
| Response views | Public shell, recipient-only mail, restricted setup | Blade initial public content, account and status email, setup closure and HTTP 403, 404, 419, 429, 500 and 503 templates | [Setup closed](glass/coverage/after/setup-closed-390.jpg) · [Status email](glass/coverage/after/mail-update-1440.jpg) |

## Supporting endpoints

The groups below refer to the same route export. Most are actions on the screens above. File, crawler and redirect routes can also be opened directly. They do not have their own application menu entries.

| Route numbers | Endpoint family and verification |
| --- | --- |
| 3–5, 51, 54–55, 67, 69, 79, 81 | Account updates, verification, sessions, login, registration, activation and recovery. Account, Access and Storefront tests check ownership, intended checkout, replay and revocation. |
| 8–12, 40 | Team, invitations, branch and role writes, working scope switch. The browser switches into combined reporting and back. Access tests cover delegated grants and suspension. |
| 14, 35–38 | Branding and content compatibility posts, protected asset previews, setup and revision writes. The current UI posts revisions. BusinessSettings tests cover conflicts, restore and safe currency changes. |
| 16–17, 19–20 | Catalogue fields, private and public media, product and status changes. Gallery save and retry are exercised in Chromium. Catalog tests cover accessory, variant, publication and archival rules. |
| 23–25 | Discovery publication, history and authorized sitemap preview. Discovery tests cover permanent redirects, settings changes and stale drafts. |
| 27, 39, 41–42 | Inventory, supplier and transfer writes. Admin tests cover one-time holds, dispatch, partial receipts, discrepancies, corrections and replay. |
| 29, 31, 58, 64 | Staff and customer order transitions, branch payment settings and checkout. Shop and OrderWorkflow tests cover reservations, status decisions, payment reconciliation, corrections, handover and return inspection. |
| 33, 57, 60, 62 | CSV, inbox read, restricted files and prescriptions. Browser checks include a scoped filtered export, disallowed cost export and separate payment and clinical access. |
| 44–45, 72 | Preferred branch, bag changes and saved item toggles. Shop and Storefront tests cover stock changes, restored favorites and invalid substitutions. |
| 47, 70, 73–77, 82–83 | Published or authorized catalogue assets, robots, hero, historical logo, icon, current logo, sitemap, health probe and permanent alias resolution. Public HTML and disabled indexing were checked locally. |

## What was exercised

- The harness completed private setup, signed in under separate synthetic roles, changed branch scope, saved a draft and published it. It checked Escape and focus return in representative dialogs. It also tested empty listings, a narrow drawer, forced colors, 200% CSS zoom and a deliberately interrupted image fetch with retry.
- Two editor tabs started on one version. After the first published, the second received a [conflict](glass/coverage/after/settings-conflict-1440.jpg) and kept its entered promotion. An owner added a [synthetic QR image](glass/coverage/after/payment-qr-390.jpg), disabled the new receiving account, added a category choice and opened the [accessory editor](glass/coverage/after/catalog-accessory-1440.jpg).
- A customer selected a malformed payment attachment, received a blocking error, kept the transfer reference, replaced the attachment and successfully resubmitted. Independent orders covered transfer review and verification, preparation and readiness, optical correction, a partial repayment with evidence and approval of a cancellation. Opening a dialog alone is a visual check. The regression suite separately verifies financial and stock effects.
- Direct requests denied an unrelated customer’s invoice and receipt, a cashier’s access to a prescription, an optician’s access to a payment file, an inventory manager’s order queue and a manager’s owner-only payment settings. The correct cashier and optician could access their respective files with private caching headers. The filtered sales export returned one matching synthetic handover for 2,950 ETB.
- Screen checks include phone, tablet and desktop at 390, 768 and 1440 CSS pixels. Home also uses 360 and 1024. Mobile-only controls are captured at applicable widths. Reduced motion and disabled WebGL isolate the layout review. The [performance report](glass-performance.md) covers rendering modes independently. Error examples use actual Blade output plus live setup, denied and missing-page responses. Email previews use sample links with no tokens. No messages went to real recipients.

The final visual inventory recorded 65 named checks, no unexpected browser failures, no document-level horizontal overflow and no broken image elements at capture time. Scrollable tables and modal content remain scrollable. A simple label scan flagged the UI SDK's three hidden category inputs. Their [visible radio buttons and group](../resources/js/glass/collection-tabs.test.tsx) carry the text and accessible group name. This scan is not a full accessibility audit.

Contact-sheet review and full-size spot checks found an initially blank navigation rail and a hidden desktop preview at phone width. The [refreshed owner view](glass/coverage/after/owner-dashboard-1440.jpg) and [phone preview](glass/coverage/after/preview-desktop-390.jpg) show both corrections. The screenshots span successive production builds. A request during bundle replacement failed once and its entire storefront group passed after the build stabilized. Build hashes are recorded in the export.

The [final phone quick view](glass/coverage/after/quick-view-390.jpg) fits the complete Add to bag button without scrolling. Browser hit tests near the top and bottom of the button passed at all three widths. The final [receipt](glass/coverage/after/receipt-768.jpg) and [invoice](glass/coverage/after/invoice-390.jpg) also passed the layout checks.

## Larger workspace

The [initial run](glass/coverage/large/initial.json), [busy-host repeat](glass/coverage/large/contended.json) and [final run](glass/coverage/large/timings.json) each completed 114 operations on separate fixtures. Filters were isolated from table rendering and routine draft saves stopped rebuilding the currency replacement list. For stock filtering, each profile had 30 samples per run.

| Input to two animation callbacks | Initial p50 / p95 | Busy repeat p50 / p95 | Final p50 / p95 | Final disabled button p50 / p95 | Final complete p50 / p95 |
| --- | --- | --- | --- | --- | --- |
| Desktop | 31 / 42 ms | 36 / 44 ms | 33 / 45 ms | 33 / 45 ms | 97 / 224 ms |
| Emulated phone | 84 / 213 ms | 139 / 285 ms | 66 / 88 ms | 67 / 88 ms | 265 / 313 ms |

The phone exceeded the 100 ms target on the first two runs. In the [busy repeat](glass/coverage/large/contended.md), the host’s one-minute load average reached 21.46 and some requests spent over three seconds in PHP. The final run began at 12.25 and ended at 6.02. The initial slowdown did not reproduce on the stock filter. The first draft save still took 167 ms for local feedback on desktop and 229 ms on phone. Machine load varied, so changes cannot be attributed solely to the application. The [full breakdown](glass/coverage/large/timings.md) includes branch changes, opening an order, pagination, payment review and saving a private draft. Callback estimates cannot verify frame presentation.

## Scope limits

Search and category results live in the storefront. There is no separate suggestions page. Customer account and order history are separate, with prescription, delivery contact and support actions inside each order. Fitting is a review outcome. Stock receipt, supplier and transfer screens handle the existing stock workflows. The app has no separate appointment calendar, product cloning, address-book manager, point-of-sale register, purchase-order module, courier console, super-operator site, async export center or additional authentication challenge. CSV is a direct download. The owner claim is a local CLI task. A user without an active staff assignment receives an access restriction. Several links appear only in notifications, invitation or recovery mail, order details or authorized previews.

Visual evidence does not establish every permission combination or every failed response. The [feature tests](../tests/Feature/) and [fault-injection run](glass-upload.md) cover complementary state transitions. The synthetic catalogue uses sample products, synthetic private attachments and an example gallery image. Supported model rendering depends on an available validated model and WebGL. No field performance, real payment provider, email delivery, live search indexing, DNS, analytics or hardware-phone claims are made here.

## Reproduce on loopback

Run from the project root after producing the application build. Use a Playwright-compatible local Chromium binary and leave port 8106 free. The executable path below is the one used in this workspace.

```bash
export CHROME="$HOME/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
scripts/glass-coverage.sh after
scripts/glass-coverage.sh large
```

The [runner](../scripts/glass-coverage.sh) starts a new socket-only PostgreSQL cluster. The [fixture](../scripts/glass-coverage.php) verifies its effective connection, temporary storage, app environment, queue and mail driver before migration or browser writes. The database, keys and private files are disposable. The [browser script](../scripts/glass-coverage.mjs) restricts traffic to loopback and exports route metadata, state checks, timing samples and screenshots. The [workspace scenario](../scripts/glass-workspace.mjs) runs independently with 132 products and 127 orders. Set `COVERAGE_SMOKE=1` for a functional smoke run without replacing evidence. The `before` option requires an archived copy of the pre-refresh application and its compiled assets supplied via `COVERAGE_APP`. The saved baseline already contains that capture.
