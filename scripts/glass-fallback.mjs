import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

// Exercise public reads on the local synthetic storefront. Never capture a form or full page.
const baseURL = process.env.SHOP_URL
assert.match(baseURL ?? '', /^http:\/\/127\.0\.0\.1:\d+$/, 'Use the isolated loopback shop')
const output = 'docs/glass/renderer'
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--disable-extensions', '--enable-unsafe-swiftshader'],
})
const report = { chromium: browser.version(), scenarios: {} }
const chunk = /\/renderer-[\w-]+\.js(?:\?.*)?$/
const selectors = '.categories button[role="radio"]'

// Keep weak references only. A strong reference here would make the teardown test invalid.
function observe(scenario) {
    if (scenario === 'remembered') sessionStorage.setItem('collection:light', '1')
    if (scenario === 'save-data')
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    const contexts = []
    const targets = []
    const seen = new WeakSet()
    const state = { created: 0, lost: 0, draws: 0, frames: 0 }
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
        if (kind === 'webgl2' && scenario === 'disabled') return null
        const ctx = getContext.call(this, kind, options)
        if (ctx && !seen.has(ctx)) {
            seen.add(ctx)
            if (kind === 'webgl2') {
                contexts.push(new WeakRef(ctx))
                state.created++
                this.addEventListener('webglcontextlost', () => state.lost++, { once: true })
            } else if (kind === '2d' && this.closest('.categories')) {
                targets.push(new WeakRef(this))
            }
        }
        return ctx
    }
    if (window.WebGL2RenderingContext) {
        const drawArrays = WebGL2RenderingContext.prototype.drawArrays
        WebGL2RenderingContext.prototype.drawArrays = function (...args) {
            state.draws++
            return drawArrays.apply(this, args)
        }
    }
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) =>
        raf((t) => {
            state.frames++
            fn(t)
        })
    window.glassProbe = {
        snapshot: () => ({
            ...state,
            contexts: contexts.filter((ref) => ref.deref()).length,
            targets: targets.filter((ref) => ref.deref()).length,
            mode: document.documentElement.dataset.glass,
            reason: document.documentElement.dataset.glassReason,
            density: document.documentElement.dataset.glassDensity,
        }),
        lose: () => contexts.at(-1).deref().getExtension('WEBGL_lose_context').loseContext(),
    }
}

const snapshot = (page) => page.evaluate(() => window.glassProbe.snapshot())
async function ready(page, reason) {
    await page
        .waitForFunction((expected) => {
            const { glassReason } = document.documentElement.dataset
            return expected
                ? glassReason === expected
                : !!glassReason && !['idle', 'loading'].includes(glassReason)
        }, reason)
        .catch(async (error) => {
            console.error('Expected', reason, 'observed', await snapshot(page))
            throw error
        })
    const state = await snapshot(page)
    assert.equal(state.mode, state.reason === 'ready' ? 'enhanced' : 'light')
    return state
}

async function select(page, index, touch = false) {
    const button = page.locator(selectors).nth(index)
    if (touch) await button.tap()
    else await button.click()
    const kind = [null, 'optical', 'sun'][index]
    await page.waitForURL((url) => url.searchParams.get('kind') === kind)
    assert.equal(await button.getAttribute('aria-checked'), 'true')
    assert.equal(await page.locator('.categories button[aria-checked="true"]').count(), 1)
    assert.equal(await page.locator('.categories button[tabindex="0"]').count(), 1)
}

async function capture(page, name) {
    const box = await page.locator('.categories').boundingBox()
    const { width, height } = page.viewportSize()
    const x = Math.max(0, box.x - 14)
    const y = Math.max(0, box.y - 14)
    await page.screenshot({
        path: output + '/' + name + '.png',
        clip: {
            x,
            y,
            width: Math.min(width - x, box.width + 28),
            height: Math.min(height - y, box.height + 40),
        },
    })
}

async function exercise(name, { mode = 'enhanced', reason = 'ready', touch = false, run } = {}) {
    console.log('Checking', name)
    const page = await browser.newPage({
        baseURL,
        viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        hasTouch: touch,
        isMobile: touch,
        reducedMotion: name === 'motion' ? 'reduce' : 'no-preference',
    })
    page.setDefaultTimeout(24000)
    const cdp = await page.context().newCDPSession(page)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    await page.addInitScript(observe, name)
    if (name === 'transparency') {
        await cdp.send('Emulation.setEmulatedMedia', {
            features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
        })
    }
    let release
    const gate = new Promise((resolve) => {
        release = resolve
    })
    let imports = 0
    await page.route('**/*', async (route) => {
        const request = route.request()
        const address = new URL(request.url())
        if (address.origin !== baseURL || !['GET', 'HEAD'].includes(request.method())) return route.abort()
        if (chunk.test(address.pathname)) {
            imports++
            if (name === 'import') return route.abort()
            if (name === 'delayed') await gate
        }
        return route.continue()
    })
    try {
        await page.goto('/?glass=' + mode + '#collection', { waitUntil: 'domcontentloaded' })
        await page.locator('.categories[role="radiogroup"]').waitFor()
        await page
            .locator('.categories')
            .evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
        await page.evaluate(() => document.fonts.ready.then(() => true))
        const state = await ready(page, reason)
        if (run) {
            report.scenarios[name] = { initial: state, ...(await run(page, cdp, release)) }
        } else {
            assert.equal(state.mode, 'light')
            assert.equal(state.created, 0)
            assert.equal(await page.locator('.categories canvas').count(), 0)
            await select(page, 1, touch)
            report.scenarios[name] = { ...state, selection: 'optical', imports }
        }
        if (['motion', 'transparency', 'save-data', 'light', 'remembered', 'auto-phone'].includes(name))
            assert.equal(imports, 0)
        // A failed modulepreload may be followed by the import request itself.
        if (name === 'import') assert(imports > 0 && imports <= 2)
        assert.deepEqual(errors, [])
    } finally {
        release()
        await page.close()
    }
}

async function rendered(page) {
    await page.locator('.categories[data-glass-moving]').waitFor()
    const pixels = await page.locator('.categories canvas').evaluate((canvas) => {
        const { width, height } = canvas
        const data = canvas.getContext('2d').getImageData(0, 0, width, height).data
        let visible = 0
        for (let i = 3; i < data.length; i += 4) if (data[i] > 10) visible++
        return visible
    })
    assert(pixels > 100)
    // Exclude both preparation draws on the detached context.
    assert((await snapshot(page)).draws > 2)
    return pixels
}

async function movement(page) {
    const tabs = page.locator(selectors)
    const first = await tabs.first().boundingBox()
    const last = await tabs.last().boundingBox()
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
    await page.mouse.down()
    await rendered(page)
    await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 12 })
    const paintedPixels = await rendered(page)
    await capture(page, 'moving')
    await page.mouse.up()
    await page.waitForURL((url) => url.searchParams.get('kind') === 'sun')
    assert.equal(await tabs.last().getAttribute('aria-checked'), 'true')
    await page.locator('.categories[data-glass-moving]').waitFor({ state: 'detached' })
    await capture(page, 'resting')
    await tabs.last().focus()
    await page.keyboard.press('ArrowLeft')
    await page.waitForURL((url) => url.searchParams.get('kind') === 'optical')
    const keyboard = await tabs
        .nth(1)
        .evaluate((el) => el === document.activeElement && el.getAttribute('aria-checked') === 'true')
    assert(keyboard)
    await page.keyboard.press('Space')
    await page.keyboard.press('Enter')
    assert.equal(await tabs.nth(1).getAttribute('aria-checked'), 'true')
    await page.waitForTimeout(1500)
    const idle = await snapshot(page)
    await page.waitForTimeout(1000)
    const end = await snapshot(page)
    assert.equal(end.draws, idle.draws)
    assert.equal(end.frames, idle.frames)
    return {
        paintedPixels,
        keyboard,
        idleDraws: end.draws - idle.draws,
        idleCallbacks: end.frames - idle.frames,
    }
}

async function stable(page, change) {
    const search = page.locator('#frame-search')
    await search.fill('Tana')
    await page.waitForURL((url) => url.searchParams.get('q') === 'Tana')
    const before = await page.evaluate(() => {
        window.original = [document.activeElement, ...document.querySelectorAll('.categories button')]
        return window.original.map((el) => [el.offsetWidth, el.offsetHeight])
    })
    const state = await change()
    assert.equal(await search.inputValue(), 'Tana')
    const preserved = await page.evaluate(
        (sizes) =>
            document.activeElement?.id === 'frame-search' &&
            [document.activeElement, ...document.querySelectorAll('.categories button')].every(
                (el, i) =>
                    el === window.original[i] &&
                    el.offsetWidth === sizes[i][0] &&
                    el.offsetHeight === sizes[i][1],
            ),
        before,
    )
    assert(preserved)
    await search.press('Backspace')
    assert.equal(await search.inputValue(), 'Tan')
    return { state, preserved }
}

async function cycles(page, cdp) {
    const samples = []
    for (let cycle = 1; cycle <= 20; cycle++) {
        await page.locator('.site-footer a[href="/about"]').click()
        await page.waitForURL((url) => url.pathname === '/about')
        await page.waitForFunction(
            () => window.glassProbe.snapshot().lost === window.glassProbe.snapshot().created,
        )
        await page.goBack()
        await page.locator('.categories').scrollIntoViewIfNeeded()
        await ready(page, 'ready')
        if (cycle === 1 || cycle % 5 === 0) {
            await cdp.send('HeapProfiler.collectGarbage')
            const { documents, nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters')
            const { usedSize, backingStorageSize, embedderHeapUsedSize } =
                await cdp.send('Runtime.getHeapUsage')
            const { created, lost, contexts, targets } = await snapshot(page)
            assert.equal(created - lost, 1)
            assert.equal(created, cycle + 1)
            assert.equal(contexts, 1)
            assert.equal(targets, 1)
            samples.push({
                cycle,
                created,
                lost,
                contexts,
                targets,
                documents,
                nodes,
                jsEventListeners,
                usedSize,
                backingStorageSize,
                embedderHeapUsedSize,
            })
        }
    }
    for (const metric of ['documents', 'nodes', 'jsEventListeners']) {
        const increasing = samples.slice(2).every((sample, i) => sample[metric] > samples[i + 1][metric])
        assert(!increasing, metric + ' increased at every post-warmup checkpoint')
    }
    return { samples }
}

try {
    await exercise('enhanced', { run: movement })
    await exercise('touch', {
        touch: true,
        run: async (page) => {
            await select(page, 1, true)
            const paintedPixels = await rendered(page)
            await select(page, 2, true)
            return { paintedPixels, selection: 'sun' }
        },
    })
    await exercise('light', { reason: 'override', mode: 'light', touch: true })
    await exercise('auto-phone', { reason: 'constrained', mode: 'auto', touch: true })
    await exercise('remembered', { reason: 'budget', mode: 'auto' })
    for (const name of ['motion', 'transparency', 'save-data']) await exercise(name, { reason: 'preference' })
    await exercise('disabled', { reason: 'webgl2' })
    await exercise('import', { reason: 'import' })
    await exercise('delayed', {
        reason: 'loading',
        run: async (page, _cdp, release) => {
            await select(page, 1)
            return stable(page, async () => {
                release()
                return ready(page, 'ready')
            })
        },
    })
    await exercise('loss', {
        run: (page) =>
            stable(page, async () => {
                await page.evaluate(() => window.glassProbe.lose())
                const state = await ready(page, 'context')
                await page.locator('.categories canvas').waitFor({ state: 'detached' })
                return state
            }),
    })
    await exercise('auto', {
        mode: 'auto',
        reason: null,
        run: async (page) => {
            await select(page, 1)
            return { actual: await ready(page, null) }
        },
    })
    await exercise('navigation', { run: cycles })
    writeFileSync(output + '/checks.json', JSON.stringify(report, null, 2) + '\n')
    console.log('Glass fallback and lifecycle checks passed')
} finally {
    await browser.close()
}
