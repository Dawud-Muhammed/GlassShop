# Branch workspace timings

The owner worked with 132 products, 127 synthetic orders and two branches in a fresh PostgreSQL cluster. Each profile performed three passes. Each pass reviewed a separate pending transfer, changed branch scope, switched pages, saved a unique private draft and read it back. No real funds, customers or external services were involved.

The desktop viewport measured 1440 × 940. The emulated phone used touch at 390 × 844, 4× CPU slowdown, 80 ms latency, 10 Mbps down and 3 Mbps up. Branch choices used the keyboard. The production application used its default rendering policy. Chromium ran headless, with request routing restricted to loopback and no browser HTTP cache. Network emulation and software rendering do not reproduce a specific handset.

Values are milliseconds. For each 30-sample filter row, cells show nearest-rank p50 / p95. Other rows list the three individual observations in pass order. Percentiles for those workflows are unverified.

| Width | Action | Count | Local | Disabled button | Request | PHP | Response start | Transfer | Complete |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1440 | all branches | 3 | 32, 21, 42 | — | 11, 6, 11 | 253, 245, 145 | 275, 266, 154 | 3, 7, 1 | 335, 303, 194 |
| 1440 | one branch | 3 | 34, 21, 31 | — | 12, 2, 3 | 318, 229, 142 | 340, 259, 152 | 4, 2, 1 | 423, 298, 182 |
| 1440 | open order | 3 | 87, 22, 32 | — | 46, 11, 10 | 278, 67, 50 | 314, 71, 56 | 2, 4, 1 | 1174, 140, 133 |
| 1440 | next orders | 3 | 43, 44, 29 | — | 5, 32, 6 | 75, 174, 46 | 83, 198, 52 | 1, 8, 1 | 136, 293, 92 |
| 1440 | next stock | 3 | 37, 29, 33 | — | 5, 12, 6 | 49, 189, 63 | 54, 204, 67 | 1, 16, 6 | 108, 508, 139 |
| 1440 | stock filter | 30 | 33 / 45 | 33 / 45 | 4 / 14 | 53 / 128 | 58 / 138 | 1 / 6 | 97 / 224 |
| 1440 | next report | 3 | 35, 28, 27 | — | 22, 5, 5 | 53, 31, 34 | 59, 35, 39 | 2, 1, 1 | 124, 78, 88 |
| 1440 | report filter | 3 | 28, 28, 43 | 28, 28, 43 | 6, 11, 4 | 75, 92, 56 | 96, 107, 61 | 5, 1, 1 | 148, 157, 107 |
| 1440 | start payment review | 3 | 21, 30, 30 | 21, 30, 30 | 9, 5, 4 | 1078, 176, 129 | 1101, 185, 137 | 1, 1, 2 | 1139, 225, 195 |
| 1440 | save draft | 3 | 167, 28, 30 | 167, 29, 30 | 58, 8, 6 | 506, 83, 152 | 647, 103, 180 | 22, 1, 2 | 895, 155, 248 |
| 390 | all branches | 3 | 33, 34, 48 | — | 15, 13, 28 | 64, 71, 71 | 181, 183, 183 | 5, 6, 5 | 247, 256, 266 |
| 390 | one branch | 3 | 22, 23, 22 | — | 8, 7, 8 | 80, 126, 78 | 177, 196, 180 | 8, 10, 8 | 272, 396, 266 |
| 390 | open order | 3 | 94, 86, 88 | — | 81, 62, 63 | 36, 53, 49 | 95, 107, 100 | 8, 8, 6 | 555, 430, 494 |
| 390 | next orders | 3 | 63, 48, 54 | — | 31, 33, 34 | 92, 48, 50 | 112, 92, 95 | 21, 24, 23 | 322, 319, 286 |
| 390 | next stock | 3 | 162, 60, 50 | — | 100, 37, 30 | 84, 37, 37 | 127, 95, 93 | 16, 14, 13 | 433, 244, 242 |
| 390 | stock filter | 30 | 66 / 88 | 67 / 88 | 34 / 43 | 45 / 72 | 94 / 102 | 14 / 15 | 265 / 313 |
| 390 | next report | 3 | 48, 46, 75 | — | 30, 29, 33 | 35, 36, 45 | 92, 91, 108 | 12, 12, 13 | 227, 249, 407 |
| 390 | report filter | 3 | 63, 150, 102 | 63, 150, 102 | 33, 84, 38 | 37, 63, 82 | 96, 147, 118 | 12, 16, 11 | 241, 698, 535 |
| 390 | start payment review | 3 | 62, 51, 53 | 62, 51, 53 | 43, 33, 34 | 118, 97, 139 | 183, 185, 196 | 9, 7, 8 | 324, 307, 337 |
| 390 | save draft | 3 | 229, 81, 97 | 230, 81, 97 | 93, 40, 42 | 236, 87, 127 | 378, 205, 234 | 28, 26, 29 | 711, 536, 530 |

Local is the interval from a trusted pointerdown or keydown to the second animation callback. Disabled button counts from the same input through two callbacks after the submitted button became disabled. A dash means that transition was absent or the series incomplete. Complete runs to the second callback following Inertia completion. Result assertions are separate. These estimates do not identify the first presented frame containing meaningful feedback, so the 100 ms acceptance target remains unverified by this check.

Request uses the start of the first fetch or XHR resource after the input. PHP sums application request time through shutdown, including a redirected desk page. Response start and transfer use browser resource timing from request initiation to first byte and first byte to final byte respectively. PHP time overlaps the browser wait and must not be added to it.

[Timing samples](timings.json) · [Initial run](initial.json) · [Large screen captures](index.md) · [Route coverage](../../../glass-coverage.md)
