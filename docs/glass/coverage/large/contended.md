# Branch workspace timings

The owner worked with 132 products, 127 synthetic orders and two branches in a fresh PostgreSQL cluster. Each profile performed three passes. Each pass reviewed a separate pending transfer, changed branch scope, switched pages, saved a unique private draft and read it back. No real funds, customers or external services were involved.

The desktop viewport measured 1440 × 940. The emulated phone used touch at 390 × 844, 4× CPU slowdown, 80 ms latency, 10 Mbps down and 3 Mbps up. Branch choices used the keyboard. The production application used its default rendering policy. Chromium ran headless, with request routing restricted to loopback and no browser HTTP cache. Network emulation and software rendering do not reproduce a specific handset.

Values are milliseconds. For each 30-sample filter row, cells show nearest-rank p50 / p95. Other rows list the three individual observations in pass order. Percentiles for those workflows are unverified.

| Width | Action | Count | Local | Disabled button | Request | PHP | Response start | Transfer | Complete |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1440 | all branches | 3 | 29, 22, 38 | — | 8, 4, 7 | 200, 128, 121 | 214, 141, 137 | 1, 1, 4 | 246, 172, 173 |
| 1440 | one branch | 3 | 24, 27, 18 | — | 2, 3, 2 | 108, 107, 71 | 117, 114, 80 | 1, 1, 2 | 143, 155, 128 |
| 1440 | open order | 3 | 28, 29, 29 | — | 24, 4, 4 | 167, 47, 41 | 174, 51, 45 | 1, 2, 1 | 293, 99, 96 |
| 1440 | next orders | 3 | 54, 20, 28 | — | 45, 9, 5 | 91, 55, 42 | 100, 61, 47 | 2, 1, 1 | 235, 105, 91 |
| 1440 | next stock | 3 | 45, 25, 25 | — | 5, 6, 6 | 59, 54, 70 | 66, 63, 76 | 1, 1, 2 | 110, 108, 116 |
| 1440 | stock filter | 30 | 36 / 44 | 36 / 44 | 4 / 8 | 54 / 85 | 59 / 94 | 1 / 2 | 98 / 158 |
| 1440 | next report | 3 | 32, 24, 27 | — | 6, 6, 6 | 40, 45, 41 | 45, 50, 48 | 1, 1, 1 | 80, 96, 81 |
| 1440 | report filter | 3 | 36, 35, 29 | 36, 35, 29 | 6, 4, 9 | 49, 39, 48 | 54, 44, 61 | 2, 1, 1 | 89, 88, 96 |
| 1440 | start payment review | 3 | 32, 29, 21 | 32, 29, 21 | 6, 6, 9 | 188, 130, 287 | 196, 142, 306 | 1, 1, 1 | 231, 181, 377 |
| 1440 | save draft | 3 | 26, 36, 55 | 26, 36, 55 | 7, 7, 11 | 116, 97, 297 | 136, 115, 352 | 1, 1, 6 | 216, 166, 497 |
| 390 | all branches | 3 | 64, 836, 418 | — | 31, 606, 274 | 147, 3474, 915 | 239, 5304, 1251 | 5, 55, 17 | 382, 7631, 1812 |
| 390 | one branch | 3 | 32, 87, 124 | — | 13, 36, 47 | 116, 425, 461 | 185, 689, 559 | 11, 15, 35 | 342, 1211, 1467 |
| 390 | open order | 3 | 231, 439, 201 | — | 202, 399, 182 | 166, 474, 209 | 214, 719, 286 | 14, 56, 7 | 1308, 3631, 1352 |
| 390 | next orders | 3 | 201, 438, 115 | — | 121, 401, 75 | 529, 466, 176 | 610, 507, 236 | 44, 33, 42 | 1407, 1438, 1339 |
| 390 | next stock | 3 | 165, 239, 169 | — | 103, 136, 111 | 141, 416, 310 | 181, 488, 346 | 20, 28, 20 | 703, 1237, 1128 |
| 390 | stock filter | 30 | 139 / 285 | 158 / 355 | 67 / 156 | 138 / 388 | 205 / 652 | 17 / 33 | 686 / 1509 |
| 390 | next report | 3 | 101, 298, 91 | — | 61, 179, 59 | 119, 424, 242 | 162, 575, 276 | 15, 14, 12 | 1276, 1271, 814 |
| 390 | report filter | 3 | 127, 159, 138 | 127, 159, 138 | 53, 80, 79 | 225, 284, 112 | 298, 363, 173 | 45, 16, 17 | 1004, 1265, 704 |
| 390 | start payment review | 3 | 158, 791, 214 | 182, 791, 215 | 112, 696, 89 | 654, 3478, 321 | 868, 4005, 477 | 18, 27, 9 | 1528, 5388, 765 |
| 390 | save draft | 3 | 1563, 214, 174 | 1563, 216, 174 | 701, 94, 87 | 1113, 295, 227 | 2244, 468, 339 | 37, 33, 27 | 4071, 1226, 945 |

Local is the interval from a trusted pointerdown or keydown to the second animation callback. Disabled button counts from the same input through two callbacks after the submitted button became disabled. A dash means that transition was absent or the series incomplete. Complete runs to the second callback following Inertia completion. Result assertions are separate. These estimates do not identify the first presented frame containing meaningful feedback, so the 100 ms acceptance target remains unverified by this check.

Request uses the start of the first fetch or XHR resource after the input. PHP sums application request time through shutdown, including a redirected desk page. Response start and transfer use browser resource timing from request initiation to first byte and first byte to final byte respectively. PHP time overlaps the browser wait and must not be added to it.

[Timing samples](contended.json) · [Initial run](initial.json) · [Large screen captures](index.md) · [Route coverage](../../../glass-coverage.md)
