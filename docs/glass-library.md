# Liquid Glass UI in the collection

The collection uses the real [GlassTabs](https://liquidglass.onemorethink.dev/docs/tabs) and its GlassLens renderer. `CollectionTabs` supplies the three category labels, selected value, change handler, accessible name and `lg` size. The radio buttons always belong to the same React tree. Search, filters, the hero button and dialogs use the shop's controls. GlassSearch would add an overlay to the existing live results, GlassSelect would multiply glass surfaces in the filter row, and GlassButton and GlassDialog would add rendering work to frequent actions and potentially sensitive content.

## Provenance

The source revision is the [Tabs registry item](https://liquidglass.onemorethink.dev/r/tabs.json) distributed with the v3.4 Beta documentation. The registry omits a Git commit. Its exact downloaded SHA-256 digest is `f8bb787b3d3a63eccee07ca5fe7d93397f6b80ee8065952c3b2d985e7d67febb`. Compare this digest before using a later download as a reference for the local diff.

[Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) is copyright 2026 Bilal Abdullah Gürşen, distributed under the [MIT license](../resources/js/glass/vendor/LICENSE). The two [UI SDK](https://github.com/vercel-labs/ui) packages, `@ui-sdk/core` and `@ui-sdk/react`, use Apache-2.0. The lockfile pins both to the registry's exact `0.1.0-beta.13` release, including integrity hashes. Their license files are installed with the packages.

The [introduction](https://liquidglass.onemorethink.dev/docs), [installation guide](https://liquidglass.onemorethink.dev/docs/installation), [layout guide](https://liquidglass.onemorethink.dev/docs/layout), [agent guide](https://liquidglass.onemorethink.dev/docs/ai) and [component index](https://liquidglass.onemorethink.dev/llms.txt) describe the source distribution. The component-specific registry supplies the dependency list. React and React DOM 19.2.8 and React types 19.2.18 satisfy the SDK's peer ranges. TypeScript 5.9.3 uses strict mode and bundler resolution with Vite 7.3.6. The shop has no Tailwind v4 or `@/` alias. Local relative imports and [scoped CSS](../resources/js/glass/collection-tabs.css) supply the structural styles, stacking and highlight rules needed here. The panel, button text and rim use the shop theme. Initial Blade content and the React control work without WebGL. Graphics imports run only in the browser.

## Reviewed source changes

The [vendor directory](../resources/js/glass/vendor) holds the selected upstream sources. The application owns [CollectionTabs](../resources/js/glass/CollectionTabs.tsx), the [deferred slot](../resources/js/glass/DeferredLens.tsx), [context lifecycle](../resources/js/glass/renderer.ts), [GPU handoff](../resources/js/glass/pipeline.ts) and [frame budget](../resources/js/glass/frame-budget.ts). The registry recommends verbatim copies. These integration changes keep the original shader, lens optics and spring values while meeting the storefront's lifecycle and privacy requirements.

| Registry file | Integration change |
| --- | --- |
| `glass-tabs.tsx` | The lens import goes through the deferred slot so changing modes never replaces buttons, focus or selection. |
| `glass-lens.tsx` | Reflections read only the category control. No page-wide snapshot, inputs elsewhere on the page, product media or private files enter the renderer. The delayed color update is canceled on teardown. On the compact path, labels stay in the DOM above the moving lens to keep their edges crisp and the extra reflection snapshot is omitted. |
| `engine.ts` | The shop passes in one detached WebGL2 context and an abort signal. When supported, shader preparation yields while the parallel compiler completes. Draws use the asynchronous GPU handoff below. Abort removes listeners and the theme observer and cancels pending work. A redundant assignment was removed for lint. |
| `glass-layer.tsx` | Only the registry's shared styles and their React 19 injector are used. Unused components, demos and the counter were omitted. |
| `dom-snapshot.ts` | The swapped position uses a direct return for lint. |

## Modes and checks

On a local development server or loopback host, use `/?glass=light`, `/?glass=enhanced` or `/?glass=auto`. A fresh page without the override uses automatic selection. All modes respect reduced motion, reduced transparency, reduced data, higher contrast, forced colors and Save-Data. The enhanced override allows explicit comparison on software graphics and bypasses automatic performance decisions. Unsupported APIs, a failed import, WebGL failure or context loss still leave the plain control usable.

Automatic mode starts with CSS and defers the graphics chunk until the selector approaches the viewport and the document is visible. It stays lightweight for coarse primary pointers on screens up to 768 CSS pixels wide or 3G and slower connections. It asks the browser to reject a major graphics performance caveat. During input, the frame budget estimates refresh from a low percentile of animation-frame intervals. When more than 10% of estimated refreshes are missed in two consecutive one-second windows, the selector falls back for the session. Only that decision is saved under `sessionStorage['collection:light']`. When storage is unavailable the current app instance remembers it. Monitoring stops on idle, hidden documents, downgrade or unmount. These callbacks estimate rendering cadence and cannot prove actual frame presentation.

- Check `document.documentElement.dataset.glass` for `light` or `enhanced` and `dataset.glassReason` for the decision. During `idle` or `loading` the static control is already interactive. Wait for `ready` before measuring a forced enhanced interaction.
- To prove the lens drew, press and hold the checked `.categories button[aria-checked=true]` or choose a different option. The renderer sets `.categories[data-glass-moving]` after its first draw. Record the canvas and the selected radio during travel, then confirm the attribute clears at rest. Keyboard changes may jump directly to the next radio. Check arrow keys, Enter, Space and the single tab stop.
- Test automatic selection in a fresh browser context. Emulate reduced motion, disable WebGL2 or block the `renderer-*.js` chunk on separate loads. For context loss, capture the detached WebGL2 context during browser setup and invoke its `WEBGL_lose_context` extension while the search field is focused. The visible canvas is a 2D draw target. Check the same button nodes, field value, focus and search results after the fallback.
- Run `node_modules/.bin/vitest run resources/js/glass` for the initial accessible markup, simulated display rates, consecutive-window threshold, idle and hidden behavior, GPU fences, slow preparation, stale-frame cancellation and listener teardown. Check the actual modes and timings in the browser report separately.

## Preparing and presenting the lens

The first software-rendered desktop run, before GPU preparation, recorded a 1,121 ms main-thread task during the first trusted category interaction. A linked shader can still require driver compilation on its first draw. A synchronous copy into the 2D canvas was waiting for that work.

- The shop now prepares the same WebGL2 program on one detached context. CSS remains fully interactive throughout preparation. The first scissored draw covers 8 × 8 pixels. The next covers 176 × 64 pixels, approximating the area of a moving tab including its rim. Both use the real shader and blank textures. Neither reads page data nor counts as evidence of a visible lens.
- The browser receives a GPU fence after each submission. Each animation-frame poll uses a zero timeout. Copies start only after completion. The engine submits at most one pending frame, coalesces further changes and discards obsolete work on rest or teardown. The detached buffer survives between frames. Polling stops on completion, failure, timeout or unmount.
- Automatic selection requires parallel shader compilation and rejects an expensive context before drawing. Its limits are 32 ms for context setup, 48 ms for compilation, 64 ms for the first draw and 32 ms for the tab-sized draw. These are conservative local decisions based on approximately two, three, four and two 60 Hz frame intervals, including scheduling time. They leave margin for input processing within 100 ms. They are independent of the two-window interaction rule. No renderer strings, GPU identifiers or CPU core counts are read.
- If automatic preparation exceeds a budget, the tab control retains its CSS fallback for the session. The safety deadline for each preparation fence is 10 seconds. The buttons never wait. This allows an outstanding draw to finish before context disposal, which can itself block while a driver compiles. The live fence deadlines are 100 ms in automatic mode and 300 ms under the local forced override.
- A slower forced path draws the real lens at 0.55 raster pixels per CSS pixel with crisp native labels above it. The normal path caps raster density at 1.25. Neither mode changes the button dimensions. The compact choice is visible in `document.documentElement.dataset.glassDensity`.

## Browser reproduction

Run against the locally served production build using the isolated sample shop. The script permits loopback GET and HEAD requests only, visits public pages as a guest and clips its screenshots to the selector. Use the same Chromium executable as the timing run.

```sh
SHOP_URL=http://127.0.0.1:8108 CHROME="$CHROME" node scripts/glass-fallback.mjs
```

The script requires additional WebGL draws beyond preparation and counts painted pixels on the 2D canvas. It uses Chromium's media emulation for motion and transparency and separate browser contexts for the network and graphics failure cases. It defers the renderer response on one load to test selection and typing before enhancement. A different case loses the real detached WebGL context while typing. It exercises repeated Inertia visits to About and Back, counts context acquisition and loss, and checks weak references to old contexts and draw targets after forced garbage collection. This is a lifecycle check with instrumentation overhead. Use the performance run for timings.

## Local result

All 14 browser cases passed on Chromium Headless Shell 159.0.8154.6 with software rendering allowed. The desktop was 1440 × 900 and the touch profile was emulated at 390 × 844. This run used the production build and normal CPU speed. It provides no physical phone or hardware GPU measurements. See the [recorded counts](glass/renderer/checks.json), [lens during a drag](glass/renderer/moving.png) and [selected category at rest](glass/renderer/resting.png).

| Check | Observed result |
| --- | --- |
| Forced enhancement | The compact path was active in both cases. Excluding the two preparation draws, the desktop drag and touch tap drew 5,632 and 1,652 visible canvas pixels in the sampled frames. The selected category and URL followed the drag and tap. Arrow keys moved focus and selection. Space and Enter kept the item selected. |
| Automatic selection | The headless desktop lacked the parallel compilation extension and released its context before any draw. The coarse-pointer phone stayed lightweight without importing the renderer. The optional chunk measured 112,063 bytes on disk and 41,458 bytes using local gzip. |
| No graphics download | The light override, automatic phone, remembered budget decision, reduced motion, reduced transparency and Save-Data each made zero renderer requests. A preloaded session decision tested persistence. Unit tests supplied the simulated dropped frames. |
| Interrupted enhancement | Blocking the graphics import and denying WebGL2 both left category selection usable. The first click worked during a held import. Delayed activation and loss of the active context preserved the search value, focus, button nodes and control dimensions. |
| Settled and remounted | The one-second settled observation recorded zero draw calls and zero animation-frame callbacks. After 20 navigation cycles the renderer had released 20 contexts. One WebGL context and one 2D target remained, as expected for the active view. |

The first test exposed a detached selector retained by Vite's stylesheet preload callback. Moving the import to module scope removed the reference. At cycles 1, 5, 10, 15 and 20, the corrected version reported 2,835 DOM nodes and 571 listeners at every checkpoint. The JavaScript heap after garbage collection grew from 5.98 MB to 7.46 MB, including 0.08 MB over the last ten cycles. The run shows stable DOM, context and listener counts. It cannot establish a flat long-term heap.
