// Isolated extra journeys. Run via scripts/glass-performance.sh journey.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
const { SHOP_URL: baseURL, DB_DATABASE, DB_HOST, LARAVEL_STORAGE_PATH, APP_ENV, CHROME } = process.env
assert(
    APP_ENV === 'testing' &&
        /^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) &&
        DB_DATABASE === 'glass_perf' &&
        DB_HOST?.startsWith('/tmp/') &&
        LARAVEL_STORAGE_PATH === DB_HOST + '/storage',
)
const output = 'docs/glass/journey/'
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--enable-unsafe-swiftshader', '--disable-extensions'],
})
const records = []
const errors = []
try {
    for (const [width, scale] of [
        [1024, 1],
        [360, 1],
        [720, 2],
    ]) {
        const phone = width === 360
        const context = await browser.newContext({
            baseURL,
            deviceScaleFactor: scale,
            viewport: { width, height: phone ? 800 : 860 },
            isMobile: phone,
            hasTouch: phone,
        })
        const p = await context.newPage()
        const cdp = await context.newCDPSession(p)
        if (phone) {
            await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
            await cdp.send('Network.enable')
            await cdp.send('Network.emulateNetworkConditions', {
                offline: false,
                latency: 180,
                downloadThroughput: 500000,
                uploadThroughput: 128000,
            })
        }
        p.setDefaultTimeout(10000)
        p.on('pageerror', (e) => errors.push(e.message.slice(0, 100)))
        await p.addInitScript(() => {
            window.measures = []
            for (const k of ['pointerdown', 'click', 'change', 'input', 'keydown'])
                document.addEventListener(
                    k,
                    (e) => {
                        if (!e.isTrusted) return
                        const start = e.timeStamp
                        requestAnimationFrame(() =>
                            requestAnimationFrame(() =>
                                window.measures.push({
                                    kind: k,
                                    start,
                                    elapsed: Math.round(performance.now() - start),
                                }),
                            ),
                        )
                    },
                    { capture: true, passive: true },
                )
        })
        const press = (el) => (phone ? el.tap() : el.click())
        async function time(action, input, result) {
            const begin = await p.evaluate(() => performance.now())
            await input()
            await result()
            const elapsed = await p.evaluate((begin) => {
                const end = performance.now()
                const flushed = () =>
                    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
                return flushed().then(() => {
                    const events = window.measures.filter((e) => e.start >= begin)
                    const first =
                        events.find((e) => e.kind === 'pointerdown' || e.kind === 'keydown') || events[0]
                    const start = first?.start ?? begin
                    const requests = performance
                        .getEntriesByType('resource')
                        .filter(
                            (r) =>
                                r.startTime >= begin && ['fetch', 'xmlhttprequest'].includes(r.initiatorType),
                        )
                        .map((r) => ({
                            delay: Math.round(r.startTime - start),
                            response: Math.round(r.responseStart - r.requestStart),
                            transfer: Math.round(r.responseEnd - r.responseStart),
                            bytes: r.encodedBodySize,
                        }))
                    return {
                        event: first?.kind,
                        estimate: first?.elapsed,
                        untilObserved: Math.round(end - start),
                        requests,
                    }
                })
            }, begin)
            records.push({ width, action, ...elapsed })
        }
        const shot = async (name) => {
            await p.evaluate(() => document.fonts.ready)
            assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
            await p.screenshot({ path: output + name + '-' + width + '.jpg', type: 'jpeg', quality: 81 })
        }
        const count = (n) => p.waitForFunction((n) => document.querySelectorAll('.tile').length === n, n)
        const param = (key, value) =>
            p.waitForFunction(
                ([key, value]) => new URLSearchParams(location.search).get(key) === value,
                [key, value],
            )
        const search = p.locator('#frame-search')
        const tabs = p.locator('.categories button')
        const guide = p.locator('.card-guide').first()
        const filters = p.locator('.toggle-filters')
        await p.goto('/?glass=auto', { waitUntil: 'domcontentloaded' })
        await p.locator('.nav-actions').waitFor()
        await time(
            'first search shortcut',
            () => press(p.locator('.nav-actions a[href*="search"]')),
            () => p.waitForFunction(() => document.activeElement?.id === 'frame-search'),
        )
        await p.keyboard.type('LU-008')
        await count(1)
        await param('q', 'LU-008')
        assert.equal(await search.inputValue(), 'LU-008')
        await search.press('Control+a')
        await search.press('Backspace')
        await count(12)
        await param('q', null)
        await tabs.first().scrollIntoViewIfNeeded()
        if (!phone) await p.mouse.wheel(0, 15)
        await time(
            'category',
            () => press(tabs.nth(2)),
            () => param('kind', 'sun'),
        )
        await p.goBack()
        await count(12)
        await param('kind', null)
        console.log(width, 'history restored')
        const sheet = width <= 840
        if (sheet)
            await time(
                'open filters',
                () => press(filters),
                () => p.locator('.filter-sheet').waitFor(),
            )
        const select = (key) =>
            p.locator((sheet ? '.filter-sheet' : '.filters-bar') + ' select[name="' + key + '"]')
        await select('shape').selectOption('round')
        if (!sheet) await param('shape', 'round')
        await select('material').selectOption('Acetate')
        if (!sheet) await param('material', 'Acetate')
        await select('sort').selectOption('desc')
        if (sheet) {
            assert.equal(new URL(p.url()).searchParams.has('sort'), false)
            await shot('sheet')
            await time(
                'apply filters',
                () => press(p.locator('.filter-sheet .luma-btn--primary')),
                () => param('sort', 'desc'),
            )
        } else await param('sort', 'desc')
        await count(3)
        assert.deepEqual(await p.locator('.tile h3 a').allTextContents(), ['Selam', 'Saba', 'Zema'])
        await p.locator('#collection').evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await shot('filtered')
        await press(p.locator('.filter-reset'))
        await count(12)
        await param('sort', null)
        await search.focus()
        await p.keyboard.insertText('missing-frame-zzz')
        await count(0)
        await param('q', 'missing-frame-zzz')
        await p.locator('.empty-panel button').click()
        await count(12)
        await param('q', null)
        await guide.scrollIntoViewIfNeeded()
        await guide.focus()
        await time(
            'keyboard size guide',
            () => p.keyboard.press('Enter'),
            () => p.locator('.measure-diagram').waitFor(),
        )
        await p.keyboard.press('Escape')
        await p.locator('.measure-diagram').waitFor({ state: 'hidden' })
        assert(await guide.evaluate((el) => el === document.activeElement))
        const tile = p.locator('.tile')
        for (const index of [0, 1]) {
            const b = tile.nth(index).locator('.card-actions button').last()
            await time(
                'choose comparison',
                () => press(b),
                () =>
                    p.waitForFunction(
                        (n) => document.querySelectorAll('.compare-chip').length === n,
                        index + 1,
                    ),
            )
        }
        await time(
            'compare',
            () => press(p.locator('.compare-bar .luma-btn')),
            () => p.locator('.compare-table').waitFor(),
        )
        await shot('compare')
        await p.keyboard.press('Escape')
        await press(p.locator('.compare-chip button').first())
        assert.equal(await p.locator('.compare-chip').count(), 1)
        await press(p.locator('.compare-clear'))
        const quick = tile.first().locator('.card-actions button').first()
        await time(
            'quick view',
            () => press(quick),
            () => p.locator('.quick-view').waitFor(),
        )
        await p.keyboard.press('Escape')
        await p.locator('.quick-view').waitFor({ state: 'hidden' })
        console.log(width, 'filters, keyboard, comparison, quick view')
        let writes = 0
        p.on('request', (r) => {
            if (r.method() === 'PUT' && r.url().includes('/bag/')) writes++
        })
        const buy = tile.first().locator('.card-buy')
        const open = p.locator('.drawer-backdrop[open]')
        await time(
            'add once',
            () => (phone ? buy.tap() : buy.dblclick()),
            () => open.waitFor(),
        )
        assert.equal(writes, 1)
        await time(
            'increase quantity',
            () => press(open.locator('.qty-stepper button').last()),
            () => open.locator('.bag-count').filter({ hasText: /2/ }).waitFor(),
        )
        assert.equal(writes, 2)
        await shot('drawer')
        await time(
            'decrease quantity',
            () => press(open.locator('.qty-stepper button').first()),
            () => open.locator('.bag-count').filter({ hasText: /1/ }).waitFor(),
        )
        await p.keyboard.press('Escape')
        await open.waitFor({ state: 'hidden' })
        await press(tile.first().locator('.card-actions button').last())
        await p.locator('.compare-chip').waitFor()
        await press(tile.first().locator('h3 a'))
        await p.waitForURL('**/products/**')
        await p.goBack()
        await p.locator('.compare-chip').waitFor()
        await count(12)
        if (scale === 2) {
            await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
            assert.equal(await p.evaluate(() => visualViewport.scale), 2)
            await shot('magnified')
        }
        console.log(width, 'bag writes, restoration, layout')
        assert.deepEqual(errors, [])
        await context.close()
    }
    // Only the copy received by this guest starts with an outdated price.
    // Let the real controller reject it and refresh the Inertia partial visit.
    const page = await browser.newPage({ baseURL, viewport: { width: 1024, height: 820 } })
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 100)))
    const path = '/?branch=1'
    const prices = []
    await page.route(
        baseURL + path,
        async (route) => {
            const response = await route.fetch()
            const body = await response.text()
            const stale = body.replaceAll('&quot;price&quot;:325000', '&quot;price&quot;:320000')
            assert(stale !== body)
            await route.fulfill({ response, body: stale })
        },
        { times: 1 },
    )
    page.on('request', (request) => {
        if (request.method() === 'PUT' && request.url().includes('/bag/')) {
            prices.push(request.postDataJSON().expected_price)
        }
    })
    await page.goto(path)
    await page.locator('.tile').first().locator('.card-actions button').first().click()
    const quick = page.locator('.quick-view')
    await quick.locator('.quick-view__price').filter({ hasText: '3,200' }).waitFor()
    await quick.locator('.card-buy').click()
    await quick.getByText(/price changed/).waitFor()
    await quick.locator('.quick-view__price').filter({ hasText: '3,250' }).waitFor()
    await page.screenshot({ path: output + 'price-review.jpg', type: 'jpeg', quality: 81 })
    await quick.locator('.card-buy').click()
    await page.locator('.drawer-backdrop[open] .bag-count').filter({ hasText: /1/ }).waitFor()
    assert.deepEqual(prices, [320000, 325000])
    await page.goto('/bag')
    await page.locator('.bag-branch').waitFor()
    assert.equal(await page.locator('.bag-branch').inputValue(), '1')
    assert.deepEqual(errors, [])
    records.push({ width: 1024, action: 'reject stale price and retry', prices, quantity: 1, branch: 1 })
    console.log('Stale price refreshed, confirmed once and retained pickup preference')
    await page.close()
} finally {
    await browser.close()
    writeFileSync(output + 'actions.json', JSON.stringify({ records, errors }, null, 2) + '\n')
}
