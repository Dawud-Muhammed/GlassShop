import { chromium } from 'playwright-core'
import { gzipSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { SHOP_URL: baseURL, DB_DATABASE, DB_HOST, LARAVEL_STORAGE_PATH, SHOP_OWNER_PASSWORD } = process.env
assert(
    /^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) &&
        DB_DATABASE === 'glass_perf' &&
        SHOP_OWNER_PASSWORD &&
        LARAVEL_STORAGE_PATH === DB_HOST + '/storage',
)
const dir = process.env.GLASS_OUTPUT || 'docs/glass/perf'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--enable-unsafe-swiftshader', '--disable-extensions'],
})
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const modes = process.argv.slice(2)
const passes = Number(process.env.PASSES || 3)

// Capture only event types and timing. Never store URLs, cookies, screenshots of private forms or entered text.
async function trace(cdp, filename, flow) {
    const events = []
    const collect = ({ value }) => {
        for (const { pid, tid, ts, dur, name, ph, id, cat, args } of value)
            if (
                [
                    'EventTiming',
                    'EventDispatch',
                    'AnimationFrame::Presentation',
                    'FramePresented',
                    'DrawFrame',
                    'DroppedFrame',
                    'BeginFrame',
                    'Paint',
                    'Layout',
                    'largestContentfulPaint::Candidate',
                    'firstContentfulPaint',
                    'LayoutShift',
                ].includes(name) ||
                (name === 'RunTask' && dur >= 50000)
            )
                events.push({ pid, tid, ts, dur, name, ph, id, cat, args: { type: args?.data?.type } })
    }
    cdp.on('Tracing.dataCollected', collect)
    await cdp.send('Tracing.start', {
        categories:
            'devtools.timeline,blink.user_timing,loading,latencyInfo,benchmark,disabled-by-default-devtools.timeline.frame',
        transferMode: 'ReportEvents',
    })
    try {
        await flow()
    } finally {
        const end = new Promise((r) => cdp.once('Tracing.tracingComplete', r))
        await cdp.send('Tracing.end')
        await end
        cdp.off('Tracing.dataCollected', collect)
        writeFileSync(dir + '/' + filename + '.json.gz', gzipSync(JSON.stringify({ traceEvents: events })))
    }
}

function observe() {
    const summary = (window.stats = { events: [], gestures: [], shifts: 0, long: [], lcp: 0 })
    const record = (type, callback, settings = {}) =>
        new PerformanceObserver((list) => list.getEntries().forEach(callback)).observe({
            type,
            buffered: true,
            ...settings,
        })
    record('event', (e) => summary.events.push([e.name, e.startTime, e.duration, e.interactionId]), {
        durationThreshold: 16,
    })
    record('largest-contentful-paint', (e) => (summary.lcp = e.startTime))
    record('layout-shift', (e) => {
        if (!e.hadRecentInput) summary.shifts += e.value
    })
    record('longtask', (e) => summary.long.push([e.startTime, e.duration]))
    for (const kind of [
        'pointerover',
        'pointerout',
        'pointerdown',
        'pointerup',
        'keydown',
        'click',
        'input',
        'focusin',
    ])
        document.addEventListener(
            kind,
            (e) => {
                if (!e.isTrusted) return
                const target = e.target.closest('button,input,select,a,.tile,dialog')
                if (!target) return
                const action = target.closest('.categories')
                    ? 'tab'
                    : target.id === 'frame-search'
                      ? 'search'
                      : target.closest('.card-guide')
                        ? 'guide'
                        : target.closest('.card-buy')
                          ? 'buy'
                          : target.closest('.save-frame')
                            ? 'save'
                            : target.closest('.qty-stepper')
                              ? 'quantity'
                              : target.closest('.card-actions')
                                ? 'quick'
                                : target.closest('.tile')
                                  ? 'card'
                                  : 'other'
                const start = e.timeStamp
                requestAnimationFrame(() =>
                    requestAnimationFrame(() =>
                        summary.gestures.push([action, kind, start, performance.now() - start]),
                    ),
                )
            },
            { capture: true, passive: true },
        )
}
async function scroll(page, cdp, mobile) {
    const start = await page.evaluate(() => {
        scrollTo({ top: 0, behavior: 'instant' })
        window.samples = []
        const frame = (t) => {
            window.samples.push(t)
            if (t - window.samples[0] < 10000) requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
        return performance.now()
    })
    const now = performance.now()
    let i = 0
    const distance = await page.evaluate(() => (document.body.scrollHeight - window.innerHeight) / 115)
    while (performance.now() - now < 10000) {
        const deltaY = (Math.floor((performance.now() - now) / 5000) % 2 ? -1 : 1) * Math.max(distance, 9)
        if (!mobile) await page.mouse.wheel(0, deltaY)
        else {
            const step = i % 24
            const y = deltaY > 0 ? 730 - step * 26 : 100 + step * 26
            await cdp.send('Input.dispatchTouchEvent', {
                type: step === 0 ? 'touchStart' : step === 23 ? 'touchEnd' : 'touchMove',
                touchPoints: step === 23 ? [] : [{ x: 284, y }],
            })
        }
        i++
        await wait(19)
    }
    if (mobile && i % 24) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    return page.evaluate((start) => {
        const times = window.samples.filter((t) => t >= start && t < start + 10000)
        return {
            duration: 10000,
            frames: times.length,
            missed60: Math.max(0, 600 - times.length) / 6,
            long: stats.long.filter(([t]) => t >= start),
            mode: document.documentElement.dataset.glass,
        }
    }, start)
}
async function run(mode, device, pass) {
    const mobile = device === 'phone'
    const id = mode + '-' + device + '-' + pass
    const page = await browser.newPage({
        baseURL,
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        isMobile: mobile,
        hasTouch: mobile,
        deviceScaleFactor: 1,
    })
    const cdp = await page.context().newCDPSession(page)
    page.setDefaultTimeout(30000)
    await page.addInitScript(observe)
    await cdp.send('Network.enable')
    await cdp.send('Network.clearBrowserCache')
    if (mobile) {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
        await cdp.send('Network.emulateNetworkConditions', {
            offline: false,
            latency: 80,
            downloadThroughput: 1250000,
            uploadThroughput: 375000,
        })
    }
    const result = { id, version: browser.version(), scroll: [], problems: [] }
    page.on('pageerror', (e) => result.problems.push(e.message.slice(0, 110)))
    const click = async (loc) => (mobile ? loc.tap() : loc.click())
    const flow = async () => {
        console.log(id, 'starting')
        await page.goto('/' + (mode === 'before' ? '' : '?glass=' + mode), { waitUntil: 'domcontentloaded' })
        await page.waitForSelector('.nav-actions')
        await page.evaluate(async () => {
            await document.fonts.ready
            await document.querySelector('.campaign__scene').decode()
        })
        await wait(400)
        result.cold = await page.evaluate(() => {
            const n = performance.getEntriesByType('navigation')[0]
            const sizes = (pattern) =>
                performance
                    .getEntriesByType('resource')
                    .filter((r) => pattern.test(r.name))
                    .reduce((n, r) => n + r.encodedBodySize, 0)
            return {
                server: n.responseStart - n.requestStart,
                transfer: n.responseEnd - n.responseStart,
                js: sizes(/\.js$/),
                media: sizes(/\.(?:webp|svg|woff2)$/),
                html: n.encodedBodySize,
                lcp: stats.lcp,
                cls: stats.shifts,
            }
        })
        await click(page.locator('.campaign__cta'))
        await page.locator('#frame-search').waitFor()
        await wait(1100)
        if (mode !== 'before') {
            await page.waitForFunction(
                () => !['idle', 'loading'].includes(document.documentElement.dataset.glassReason),
            )
            await page.evaluate(() => {
                window.stats.lensMoves = 0
                const watcher = new MutationObserver((entries) => {
                    for (const entry of entries) if (entry.oldValue === null) window.stats.lensMoves++
                })
                watcher.observe(document.querySelector('.categories'), {
                    attributes: true,
                    attributeFilter: ['data-glass-moving'],
                    attributeOldValue: true,
                })
                window.addEventListener('pagehide', () => watcher.disconnect(), { once: true })
            })
        }
        result.actual = await page.evaluate(() => document.documentElement.dataset.glass || 'before')
        result.reason = await page.evaluate(() => document.documentElement.dataset.glassReason)
        if (pass === 1) await page.screenshot({ path: dir + '/' + mode + '-' + device + '.png' })
        const tabs = page.locator('.categories button')
        const search = page.locator('#frame-search')
        for (let i = 0; i < 10; i++) {
            await click(tabs.nth([1, 2, 0][i % 3]))
            await wait(95)
        }
        await click(tabs.first())
        await click(search)
        for (let i = 0; i < 3; i++) {
            await page.keyboard.type('Tana', { delay: 55 })
            for (let j = 0; j < 4; j++) {
                await page.keyboard.press('Backspace')
                await wait(55)
            }
        }
        await wait(420)
        const tile = page.locator('.tile').first()
        await tile.scrollIntoViewIfNeeded()
        if (!mobile) {
            const box = await tile.boundingBox()
            for (let n = 0; n < 10; n++) {
                await page.mouse.move(box.x + 80, box.y + 110)
                await wait(60)
                await page.mouse.move(3, box.y + 110)
                await wait(60)
            }
        }
        console.log(id, 'overlays')
        const heap = async () => {
            await cdp.send('HeapProfiler.collectGarbage')
            return {
                ...(await cdp.send('Memory.getDOMCounters')),
                heap: (await cdp.send('Runtime.getHeapUsage')).usedSize,
            }
        }
        for (let i = 0; i < (pass === 1 ? 21 : 10); i++) {
            await click(tile.locator('.card-guide'))
            await page.locator('dialog[open] .measure-diagram').waitFor()
            await page.keyboard.press('Escape')
            await page.locator('dialog[open] .measure-diagram').waitFor({ state: 'hidden' })
            if (i === 0 || i === 20) (result.cycles ??= []).push(await heap())
        }
        await click(tile.locator('.card-actions button').first())
        await page.locator('.quick-view').waitFor()
        await page.keyboard.press('Escape')
        await click(tile.locator('.card-actions button').last())
        await page.locator('.compare-bar').waitFor()
        await click(page.locator('.compare-clear'))
        await click(tile.locator('.save-frame'))
        await tile.locator('.save-frame[aria-pressed=true]').waitFor()
        console.log(id, 'bag')
        const begin = await page.evaluate(() => performance.now())
        await click(tile.locator('.card-buy'))
        await page.locator('.drawer-backdrop[open]').waitFor()
        result.cart = await page.evaluate((begin) => {
            const e = stats.gestures.find(([, type, t]) => t >= begin && type === 'click')
            const start = e?.[2] || begin
            const requests = performance
                .getEntriesByType('resource')
                .filter((r) => r.startTime >= begin && ['fetch', 'xmlhttprequest'].includes(r.initiatorType))
            return {
                total: performance.now() - start,
                requests: requests.map((r) => ({
                    delay: r.startTime - start,
                    server: r.responseStart - r.requestStart,
                    transfer: r.responseEnd - r.responseStart,
                    bytes: r.encodedBodySize,
                })),
            }
        }, begin)
        await page.keyboard.press('Escape')
        await wait(320)
        if (!process.env.SKIP_SCROLL && pass === 1)
            for (let j = 0; j < 2; j++) result.scroll.push(await scroll(page, cdp, mobile))
        result.extraBytes = await page.evaluate(() => ({
            js: performance
                .getEntriesByType('resource')
                .filter((e) => e.name.endsWith('.js'))
                .reduce((sum, e) => sum + e.encodedBodySize, 0),
            styles: document.querySelectorAll('link[rel=stylesheet]').length,
        }))
        result.modeEnd = await page.evaluate(() => document.documentElement.dataset.glass || 'before')
        result.reasonEnd = await page.evaluate(() => document.documentElement.dataset.glassReason)
        Object.assign(result, await page.evaluate(() => window.stats))
    }
    try {
        if (pass === 1) await trace(cdp, id, flow)
        else await flow()
        if (pass === 1 && !process.env.SKIP_SCROLL) {
            await page.goto('/staff/login')
            await page.fill('#email', 'perf@example.test')
            await page.fill('#password', SHOP_OWNER_PASSWORD)
            await page.click('form button[type=submit]')
            await page.waitForURL('**/admin')
            await page.goto('/admin/inventory')
            await page.waitForSelector('main h1')
            result.dashboard = []
            await trace(cdp, id + '-staff', async () => {
                for (let j = 0; j < 2; j++) result.dashboard.push(await scroll(page, cdp, mobile))
            })
        }
    } finally {
        writeFileSync(dir + '/' + id + '.json', JSON.stringify(result))
        await page.close()
        console.log(
            id,
            result.actual,
            result.modeEnd,
            result.lensMoves,
            result.gestures?.length,
            result.problems,
        )
    }
}
try {
    for (const mode of modes.length ? modes : ['enhanced', 'light', 'auto'])
        for (const profile of process.env.PROFILE ? [process.env.PROFILE] : ['desktop', 'phone'])
            for (let i = Number(process.env.FIRST_PASS || 1); i <= passes; i++) await run(mode, profile, i)
} finally {
    await browser.close()
}
