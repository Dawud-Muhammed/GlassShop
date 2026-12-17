# GlassShop · Luma Optical

The storefront and shop desk share a Laravel 13 application, PostgreSQL, Inertia, React and TypeScript. The homepage uses a [responsive showroom photograph](docs/hero-artwork.md). Custom portraits retain the GSAP campaign, and the Three.js product viewer works independently. See [the engineering log](PROGRESS.md) for the migration rehearsal, test results and matched screenshots.

See the [white storefront checks](docs/glass-verification.md), [route coverage](docs/glass-coverage.md), [Liquid Glass integration](docs/glass-library.md) and [performance evidence](docs/glass-performance.md). Automatic mode keeps native controls active during graphics initialization. On loopback, use `?glass=light`, `?glass=enhanced` or `?glass=auto` to compare the presentation.

## Launch a configured installation

Run `bash run-local.sh` from the repository. Visit the [storefront](http://127.0.0.1:8000), [staff sign-in](http://127.0.0.1:8000/staff/login) or [Mailpit inbox](http://127.0.0.1:8025). Customers register or sign in through the profile icon. Staff and the owner use the footer link. The launcher binds to loopback and starts this checkout's embedded PostgreSQL cluster on port 55432 when needed.

For `APP_ENV=local`, the launcher starts a database queue worker and scheduler and routes outgoing mail to Mailpit on port 1025. Install the `mailpit` executable for invitations and password recovery. If unavailable, the launcher discards mail and prints a warning. Login and order data still work. Keep `APP_URL` consistent with the browser address used to open email links. Stop the launcher with Ctrl+C. It shuts down only services it started. If you restart Mailpit, its default in-memory inbox will be empty.

Before moving or renaming the project folder, stop the launcher and check that the embedded PostgreSQL server has stopped. PostgreSQL keeps the absolute path it used at startup. The launcher checks this path and the server's readiness before starting the web app. If it reports an old path, keep the database files intact and stop the server from its original location before moving the project.

### Use this release on the completed 52-file baseline

This release has no database migration. Use the existing environment, key, data and private files. For an already configured checkout, rebuild changed assets with `npm run build` and restart the local launcher. Do not align migration history again, reset the shop or run the sample seeder. The existing owner can use [Business settings](http://127.0.0.1:8000/admin/settings) and [SEO & Discoverability](http://127.0.0.1:8000/admin/discovery) after signing in.

The protected owner has all catalogue permissions. Existing staff assignments are unchanged. To update the stored permission dictionary during a planned upgrade, `php artisan db:seed --class=PermissionSeeder` is repeatable. It adds keys and refreshes the protected owner. Review the grants for existing managers yourself, including branch settings, publication, restoration and discovery. No new grants are added automatically to existing staff roles.

Keep the original database time convention. Existing installations without `DB_TIME_ZONE` read and write naive timestamps in their historical Africa/Addis_Ababa time. New installations use UTC through `.env.example`. Changing this setting on an existing database would reinterpret recorded instants. Moving old databases to UTC requires a separate, verified conversion of the stored timestamps. The time zone selected in Business settings controls presentation and local business dates independently.

### Historical upgrade from the old grouped migrations

These instructions apply only to installations that predate the completed migration split.

Back up the database, private uploads and existing `APP_KEY` together. Keep the key and all files under `.local-db` private. Run these steps with PostgreSQL available. Do not reset the database or regenerate the key.

```bash
composer install
php artisan luma:align-migrations --pretend
php artisan luma:align-migrations
php artisan migrate
php artisan db:seed --class=PermissionSeeder
npm ci
npm run build
bash run-local.sh
```

Run `luma:align-migrations` **before** the first migration on a database that used the original grouped files. The command checks the tables and replaces the old names in Laravel's `migrations` table in one transaction. It preserves batch numbers and leaves shop records alone. The preview changes nothing, and repeating the command after alignment is safe. Fresh installations can skip both alignment commands.

If the shop still uses the original order system, `php artisan migrate` then applies the pending changes.

- Existing staff receive a limited Shop desk role in Bahir Dar (MAIN). Check their assignments before processing new orders. Owners retain full access. Re-running PermissionSeeder adds catalogue keys and refreshes the protected owner while preserving modified templates, custom roles and assignments.
- Each old frame becomes a product with its existing SKU and ID. Both hyphen and en-dash sizing codes are read. Unknown specifications stay empty. Historical order lines keep the names, prices and quantities on the sale.
- Previous placed orders become Requested. Previously ready, unpaid orders become Accepted and require payment verification before proceeding. Collected orders become Completed with their recorded total treated as paid under the old pay-at-pickup workflow. No bank reference or payment proof is invented. Cancelled orders stay closed. Original stages are recorded in the timeline.
- The previous shop deducted open orders at checkout. The upgrade restores the held units to physical stock and records matching reservations once. Confirm the opening counts against each location before trading.

### Reading the migrations

Each of the 35 tables has one `create_*_table.php` file in [database/migrations](database/migrations). Ten later files change one table apiece, and seven files populate or convert data. The filename prefix determines the order in which Laravel runs them.

| Prefix | Purpose |
| --- | --- |
| `0001_01_01` | Accounts, password resets, sessions, cache and jobs |
| `2026_12_15` | Original frames, orders, order items and shop settings |
| `2026_12_16_01` | Branches, staff permissions, roles and invitations |
| `2026_12_16_02` | Products, frame variants, media and branding |
| `2026_12_16_03` | Branch assignment, stock, transfers, suppliers, audits and notifications |
| `2026_12_16_04` | Order stages, quotes, payments, refunds, prescriptions, handovers and returns |

For example, `030001` adds a nullable branch ID to orders, `030002` assigns the original branch to existing orders, and `030003` makes the column mandatory. Schema Builder defines the columns, keys, ordinary indexes and generated availability. Named PostgreSQL checks and partial indexes enforce rules such as one pending payment per order.

On a disposable database, `php artisan migrate:rollback` reverses the last batch, and `php artisan migrate:rollback --step=1` reverses the last file. The order import records the original stages so it can restore untouched legacy orders. Later payments, order decisions or inventory changes can prevent reversal. Laravel commits each migration independently, so a failed batch rollback can leave earlier steps reversed. Restore matching database and file backups to go back after the shop has recorded new activity.

### Install a fresh shop

Use PHP 8.4.1 or a newer compatible PHP 8 release, Composer 2, PostgreSQL, Node 22.12+ and npm. Enable PDO PostgreSQL, GD with WebP, mbstring, fileinfo, OpenSSL, tokenizer, DOM and XML. Use a new PostgreSQL database and a role that owns it. Run the following only on the new installation.

```bash
cp -n .env.example .env
composer install
php artisan key:generate
```

Set the DB connection and credentials in `.env`. Run `php artisan migrate` and `php artisan db:seed --class=PermissionSeeder`. For sample inventory, use `php artisan db:seed` on the fresh database. Create the first owner with `php artisan luma:owner owner@example.test`, substituting an unused address. The command prompts for name and password. Then run `npm ci`, `npm run build` and `bash run-local.sh`.

## Set up the business

An unclaimed installation stays private even with a sample catalogue. On a new installation, the first owner signs in at `/staff/login` and opens Business settings to resume the seven-step setup. Follow the links to the account, branch, payment, catalogue and discovery editors. Check any warnings and confirm the final review to open the shop locally. Existing configured shops skip onboarding.

Use the business scope for shared defaults and a branch scope for permitted local overrides. Save a private draft, check the changes and previews, then publish with a reason. Restore a previous version into a draft and publish it as a new change. Review the current revision before retrying a conflict. Uploaded brand assets, saved items and documents use the private disk. Include it with the application key and database in recovery plans.

Ethiopia, UK and UAE presets supply ETB, GBP and AED formats. Review the time zone, clock, phone prefix, postal requirements, local fees, taxes and lens choices for the shop. A selling currency or precision change requires owner review, explicit replacement prices, known costs and charge amounts, and resolution of financial blockers. No automatic exchange rate is applied.

1. Open **Team & branches**. Review the MAIN address, hours, pickup eligibility and manager. Create and switch to other branches as needed. Only individual branches accept changes. All branches is a reporting scope. Staff see a switcher only with appropriate assignments and switching rights.
2. In **Payment methods**, enter the shop's actual bank, Telebirr or M-PESA details and instructions for each branch. No real destinations are supplied. Disable an old destination and add a replacement to retain its history. An accepted order without an active payment destination waits for one.
3. Edit **Business settings** for branding, policies, hero copy, delivery, contact and featured content. Use **Catalogue** to define attributes, draft a product, add variants, preview and publish. Stock starts at zero for a new SKU. Record the initial physical count or receive units at the appropriate branch. A branch with pickup disabled keeps its physical balance and stops supplying checkout.
4. Use JPEG, PNG or WebP photos, MP4 or WebM videos and self-contained GLB or embedded glTF 2.0 models. The launcher accepts up to 20 MB per upload and 50 MB per request. Use smaller batches for large galleries. Photos are optimized to WebP with the long edge capped at 1920 px. The optional featured model appears beneath the main campaign. With no photograph, the procedural frame illustration is available.
5. Invite staff using an unused email. Review branch roles first. Links expire after 24 hours, and resending replaces the link. A changed role can invalidate the original offer. The five templates are Branch Manager, Cashier, Inventory Manager, Sales Assistant and Optician. Grant access to the page as well as the actions staff need there. Optical downloads, transaction evidence, customer contacts, valuation, exports and consolidation have independent checks. Ctrl+K or Cmd+K opens desk navigation and tab-specific filtered views.

6. In **SEO & Discoverability**, review the visible page content, FAQs, sitemap preview, structured facts, overrides, crawler access and redirects. Initial HTML is generated by Laravel. No extra rendering service is needed. Local and setup pages remain outside the index. Confirm the HTTPS domain, ownership, DNS, certificates, search consoles and sender identity separately. Saving identifiers alone does not connect an analytics service.

## Process orders

Customers can build a bag before signing in. Checkout requires a single branch with enough units for every line. Order requests reserve those units atomically. Staff review prescriptions, resolve corrections, then accept the subtotal or issue an itemized quote. New charges require shopper approval. Payment instructions appear once the accepted amount is known.

A screenshot starts a manual review. Compare the actual receiving account, amount, transfer date and reference. Reject unresolved evidence only after reconciling the transfer. Multiple partial payments can cover a balance. Full verified funds move the order to Confirmed. Staff prepare the order, mark it ready and verify both the collector and one-time code. Handover consumes the reservation and issues physical stock. For delivery this records handover to the owner's representative. Delivery tracking is outside this release.

The default payment window is **48 hours** per branch, editable from 1 to 720 hours. The scheduled expiry job runs every minute. Staff review time, pending proof, partial payments, unresolved prescriptions, cancellation review and missing payment methods protect the hold. Late funds after expiry or cancellation require reconciliation and a refund. Older closed orders without a recorded payment destination require manual reconciliation. They do not reopen the order. A paid cancellation and its repayment are separate decisions. A collected unit returns to inventory only after receipt and inspection.

Use **Stock** for counts, damage, unavailable units, releases after inspection, loss, receiving and linked corrections. Transfers hold at authorization, issue at dispatch and add only what arrives at receipt. Reconcile shortages by recording additional units found and the reason for any write-off. The ledger retains the original movements.

Money uses integer minor units with zero, two or three decimal places. Existing historical orders without currency metadata retain ETB. New documents use the order’s saved identity, terms and currency. Reports separate currencies and use branch-local business dates. Stock movement exports identify the stable variant ID and the current SKU. Earlier movements have no independent historical SKU field. Sales use handover time. Product performance uses historical item prices before extra charges and refunds. The payments and refunds reports use verification time. Branch performance attributes verified refunds to their original completed orders. Valuation uses physical stock at current known cost. Stock reports are current snapshots. Use the movement report for changes over a date range.

## Production operations

Serve only `public/` over HTTPS. Set `APP_ENV=production`, `APP_DEBUG=false`, a canonical HTTPS `APP_URL`, `SESSION_SECURE_COOKIE=true`, `SESSION_ENCRYPT=true`, and `QUEUE_CONNECTION=database`. Use secret management for `APP_KEY`, database credentials and authenticated SMTP. Configure `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_SCHEME`, `MAIL_USERNAME`, `MAIL_PASSWORD` and `MAIL_FROM_ADDRESS`. Omit `MAIL_URL` unless supplying a complete transport URL. Log and failover transports suppress secret account links.

Run `php artisan queue:work --tries=4 --sleep=1` under a supervisor and run `php artisan schedule:run` every minute. Restart workers after code changes. Check failures with `php artisan queue:failed`. Mail jobs run after commit and recheck access before delivery. Keep private storage outside the web root. Preserve backups of the application key, private files and database. Review operational privacy controls, file scanning, retention and recovery before accepting live records.

## Verification

Run `bash scripts/php-tests.sh` for the PostgreSQL suite. It creates a temporary socket-only cluster and checks the resolved data directory, **luma_test** database, private storage root and array mailer before calling `php artisan test`. It removes its own cluster on exit. Use `DB_TIME_ZONE=UTC bash scripts/php-tests.sh` for fresh-install time semantics. Both test scripts accept `PG_BIN` pointing to a directory containing PostgreSQL server binaries and require uncached Laravel configuration. For the frontend run `npm run lint`, `npm test`, `npm run typecheck` and `npm run build`. For hot reload, use `npm run dev` alongside the PHP server.

- `node scripts/homepage.mjs showroom` captures the hero and footer at four widths on the running sample storefront. It checks alignment with the collection, the full photo, compact layouts, keyboard navigation, product size guides and search. A browser-only override checks the original custom portrait dimensions and motion. Use an unmodified sample catalogue and the default campaign for comparison.
- `bash scripts/browser-tests.sh` runs the browser flows on an isolated cluster, storage root, queue and Mailpit. It needs PostgreSQL binaries (or the bundled cluster binaries), createdb, curl, setsid, Mailpit and Playwright Chromium. Set `CHROME` to a compatible local Chromium executable if needed. Stop the Vite dev server first. Reserve loopback ports 8093, 8113 and 1113. The script creates and cleans its own disposable data. Set `SCREEN_DIR` to a separate writable directory for synthetic browser captures, including the Orbit card fixture.
- Source lives in `resources/js`, `resources/css`, `app/Shop` and `app/Http`. Font notices live in `licenses`. The local 3D viewer is described in [the motion notes](resources/js/optics/README.md).

## Email on Vercel

Set `GOOGLE_MAILER_CLIENT_ID`, `GOOGLE_MAILER_CLIENT_SECRET`, `GOOGLE_MAILER_REFRESH_TOKEN` and `MAIL_FROM_ADDRESS` as sensitive production variables. Use a Gmail account with the Gmail API enabled and a refresh token authorized for `gmail.send`. The sender address must match that account. Keep these credentials out of the repository and client bundle.

The hosted demo uses in-memory mail during setup and Gmail for application requests. Reserved example domains such as `.test` cannot receive messages. Owners can open settings and select **Send test email** to check the configured sender’s inbox. Staff sign in directly at `/staff/login`.
