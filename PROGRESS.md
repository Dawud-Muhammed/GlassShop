# GlassShop release log

## Baseline and homepage

- Inspected routes, services, storage, migrations, policies, authentication, jobs, rendering, layouts, motion and tests. The existing Laravel 13 shop uses one SKU per frame, encrypted private prescriptions, session bags and PostgreSQL. It deducted stock at placement. The old desk had coarse staff access, local browser audit data and manual display stages. There was no branch ledger, permission catalogue, payment or refund ledger.
- Captured Chromium baselines in [docs/screenshots](docs/screenshots) before editing. All 18 PHP tests (481 assertions, disposable PostgreSQL), six Vitest checks, lint and TypeScript passed. The locally installed browser required the CHROME executable override.
- Removed the optional fit-guide button, component, CSS, hash/debug entry points and GSAP pin. Preserved the independent product viewer and the main campaign. Measured the portrait, ring and headline at 75% across 1440×900, 820×1180 and 390×844. CTA dimensions are unchanged. The sizing information remains with a 0 px gap to the footer.
- Kept existing frame IDs as sellable variant IDs. The inventory migration converted legacy deductions for open orders into holds, preserving sellable stock. Branch-specific writes require one selected branch.

## Implementation approach

Used separate disposable PostgreSQL clusters for backend tests, browser workflows and the migration rehearsal. The configured database was upgraded in place. No database reset was run on the shop.

## Access and catalogue

- Added branch assignments, owner protection, role templates and permission catalogue, staff invitations, staff-only login, account recovery, revocable sessions and branch selection. The original branch is Bahir Dar (MAIN).
- Ran seed and delegation tests on isolated PostgreSQL. Inspected a queued invitation in local Mailpit and activated the invited account in Chromium. Checked manager and cashier navigation across branches and immediate suspension.
- Added editable settings, product records linked to existing frame IDs, multiple SKUs, attributes, photos, video and model presentation. Exercised a two-variant draft, photo and GLB upload, publication, featured model, WebGL-disabled fallback, edit and archive on an isolated shop.

## Inventory and ordering

- Added physical, reserved and unavailable balances, signed ledger entries, count reconciliation, suppliers, low stock, transfer holds, transit, receipt and shortage resolution. Two concurrent authenticated checkouts for the last unit produced one success and one validation rejection. Confirmed single release on retry.
- Connected review, quote versions, manual verification, encrypted evidence, customer updates, optical review, readiness, code-based handover, cancellations, returns and refunds. Browser exercise used a mobile shopper and desktop owner through revised quote, payment, collection and partial refund.
- Added database notifications and queued email. Scope checks run again at delivery. Dashboard, reports and export use branch permissions and EAT dates. Confirmed daily report/CSV equality with test records and blocked cross-branch access.
- First integrated suite passed 32 tests and 1,029 assertions. Further tests and migration rehearsal in progress. Repeated test sign-ins and registration exposed a shared rate-limit bucket, now split by operation.

## Upgrade and verification · 16 December 2026

Restored a private PostgreSQL dump into a separate cluster, migrated the copy, compared quantities, then applied all four migrations to the configured local database. The pre-upgrade dump is stored outside public assets at `.local-db/pre-glassshop-20261216-104110.dump` with mode 0600. Keep it private and retain the original key. No push or deployment was performed.

| Check | Result |
| --- | --- |
| Existing shop | 3 accounts, 1 order, 12 variants and 103 available units before and after. 104 physical units include one reserved unit. |
| PermissionSeeder | Ran twice locally. All 69 catalogue keys on the owner. Customized templates, assignments and custom roles also verified in isolated tests. |
| PostgreSQL | 44 tests passed, 1,275 assertions. Includes legacy backfill, stock and transfer retries, refunds, partial payments, late transfers, quote corrections, both types of handover, protected documents, cross-branch access, role changes, mail rechecks and matching CSV totals. |
| Frontend | Six Vitest tests passed. ESLint, TypeScript and Vite production build passed. Composer validation and locked install dry run passed. GD is now a declared requirement. |
| Browser | Four isolated Chromium workflows passed. Two checkouts raced for the last unit across separate sessions and server workers. One succeeded and the other got HTTP 422. Retrying the successful request and repeating rejection left one order and one stock release. |
| Email | A real database worker delivered branded invitations, password resets and shop updates to local Mailpit. Browser activation, password reset, branch switching and suspension passed. The integrated run exposed an empty MAIL_URL override. Setting an explicit local SMTP URL fixed it and the rerun passed. |
| Catalogue and order UI | Draft with two SKUs, GLB preview, publish, spotlight, keyboard controls, photo fallback with WebGL disabled, edit and archive passed. The mobile shopper and desktop owner completed review, quote acceptance, manual proof, preparation, collection and a partial refund. |
| Local services | Storefront and Mailpit returned HTTP 200. The scheduler lists orders:expire every minute. No failed jobs were present at verification. Temporary clusters, test mail and fixture storage were cleaned up. |

### Homepage evidence

Chromium with reduced motion, matched viewport and resting frame. Dimensions below are CSS pixels rounded to two decimals. Both the model width and height and both ring dimensions are within 0.1 percentage point of 75%. The call-to-action dimensions stayed fixed. Each width showed the sizing guide, no assembly button, no horizontal overflow and zero gap before the footer. The regular motion check verified pointer movement, no pin spacer, keyboard activation and catalogue search.

| Viewport | Portrait height | Ring width × height | Heading size | Hero | Fit guide |
| --- | --- | --- | --- | --- | --- |
| Desktop 1440 × 900 | 891 → 668.25 | 1286.24 × 1232.05 → 964.68 × 924.04 | 92.45 → 69.34 | [Before](docs/screenshots/before-1440.png) · [After](docs/screenshots/after-1440.png) | [Before](docs/screenshots/before-fit-1440.png) · [After](docs/screenshots/after-fit-1440.png) |
| Tablet 820 × 1180 | 719.80 → 539.84 | 1148 × 684.39 → 861 × 513.30 | 75.44 → 56.58 | [Before](docs/screenshots/before-820.png) · [After](docs/screenshots/after-820.png) | [Before](docs/screenshots/before-fit-820.png) · [After](docs/screenshots/after-fit-820.png) |
| Mobile 390 × 844 | 507 → 380.25 | 546 × 489.52 → 409.50 × 367.13 | 46.22 → 34.66 | [Before](docs/screenshots/before-390.png) · [After](docs/screenshots/after-390.png) | [Before](docs/screenshots/before-fit-390.png) · [After](docs/screenshots/after-fit-390.png) |

Also captured an isolated [desktop desk](docs/screenshots/admin-1440.png), [mobile desk](docs/screenshots/admin-390.png) and [mobile checkout](docs/screenshots/mobile-checkout.png) with synthetic data.

### Operational decisions and limits

- [Setup and operations](README.md) cover the launcher, worker, scheduler, SMTP, role delegation, migrations, private storage and test commands. The existing local environment file was preserved. Local mail stays in Mailpit when launched with `bash run-local.sh`. Session encryption defaults to enabled, which can require signing in again.
- The owner needs to configure real receiving accounts per branch. The default 48-hour payment window starts when a method is available. Actual transfers and external repayments require human verification. No bank integration, production SMTP, real-money transactions or remote deployment were tested.
- The order board now reflects server stages. Changing a stage requires its authorized workflow and supporting evidence. Browser-only stages and local audit entries from the former desk are not authoritative. Saved views are scoped to the current tab, user, permissions and branch.
- Historical opening counts are reconstructed from the old stock and open order lines. The old system had no server-side movement ledger or individual payment verification records. None were fabricated. Unknown historical cost is excluded from current valuation. Stock snapshots show current balances, and movement history supports date ranges.
- Browser checks used Chromium at desktop, tablet and mobile widths. Physical devices and other browser engines were not tested. Models must be self-contained. The original woman-and-ring composition stays in place with optional featured 3D content below it.

## Per-table migrations · 16 December 2026

Split the original nine files into 35 table creations, ten single-table alterations and seven data migrations. [The migration guide](README.md#reading-the-migrations) describes their order and the one-time history update for existing installations.

- Compared PostgreSQL schema dumps from the original and split migration sets. All 125 application constraints and 94 indexes matched. PostgreSQL prints the zero defaults for `orders.paid` and `orders.refunded` with an explicit `bigint` cast on a fresh installation. Both still default to zero.
- Rehearsed fresh installation, seeding, a full rollback, step-by-step rollback, legacy upgrade and replay in isolated databases. The legacy order returned to `placed` during rollback, then regained one reservation on upgrade. The PHP suite passed 48 tests with 1,307 assertions. All edited PHP files passed syntax checks and Pint.
- Updated the local migration history in place. The three existing batches now contain 11, 2 and 39 records. No migrations remain pending. Row comparisons matched for all 29 account and shop tables, including 12 variants, one order and 103 available units.
- The private database backup and original migration sources are in `.local-db/pre-migration-split-20261216-112433.dump` and `.local-db/pre-migration-split-20261216-112433.tar.gz`. Keep both private.
