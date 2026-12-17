# Local role checks

Chromium visited the desk on 16 December 2026 at 390 × 844, 820 × 1180 and 1440 × 900 with reduced motion. These checks used the built app, a separate socket-only PostgreSQL database, local array mail and isolated private files. Five staff logins each held exactly one seeded role at one of two synthetic locations. Five synthetic orders covered Requested, Accepted with proof under review, Confirmed, Preparing and Ready. No external payments or mail were involved.

## Staff results

Each row includes every visible desk tab, profile, inbox, the account menu and keyboard quick navigation. Each page, expanded panel or dialog was measured at all three widths. Counts include the additional screens shown below. Links open representative desktop captures.

| Role | Additional checks | Viewport checks | Dashboard links OK | Forbidden tabs returned 403 |
| --- | --- | ---: | ---: | ---: |
| [Optician](screenshots/release-role-optician.png) | Timeline, optical review, preparation and readiness | 30 | 13 | 9 |
| [Cashier](screenshots/release-role-cashier.png) | Timeline, handover, verification and proof rejection | 33 | 14 | 8 |
| [Inventory Manager](screenshots/release-role-inventory-manager.png) | Adjustment, transfer, attributes and product editor | 33 | 4 | 8 |
| [Sales Assistant](screenshots/release-role-sales-assistant.png) | Timeline, acceptance, rejection, quote, catalogue and product details | 45 | 15 | 6 |
| [Branch Manager](screenshots/release-role-branch-manager.png) | Order actions, inventory forms, catalogue, team, roles, branches, history and branch preview | 93 | 24 | 2 |
| **Total** | | **234** | **70** | **33** |

- Navigation matched the assigned permissions. Each account showed a static branch label. Direct requests to excluded desk destinations returned 403.
- No unexpected HTTP errors, JavaScript exceptions, console errors or horizontal page overflows appeared. Wide tables and the stage board use their own scrolling regions. The tested dialogs received focus and closed with Escape.
- The dashboard link count covers additional filtered requests. Their HTTP responses were checked separately from the viewport measurements. Role checks opened action dialogs without submitting decisions. Transaction behavior is covered separately by order and inventory tests.
- Desktop review identified a truncated catalogue search hint. The shorter hint was visible in full when the Sales Assistant checks ran again.

## First owner and settings

The local bootstrap created a new owner on the empty disposable installation. The [private setup wizard](screenshots/release-settings-wizard.png) resumed after a reload. A test logo and new shop name survived a saved draft. Desktop, mobile, email and print previews opened. Publication and restoration of version 0 returned the original display name.

The [regional editor](screenshots/release-settings-region.png) showed the respective currency and time zone when choosing Ethiopia, the UK and the UAE. A branch-specific Dubai time zone was published at tablet width. The seven setup steps completed locally. Database tests cover the separate financial cutover checks and stale edits.
