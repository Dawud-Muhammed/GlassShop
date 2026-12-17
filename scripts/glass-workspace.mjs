// This module is run only by the isolated glass-coverage.sh large scenario.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'

export async function timingTable(samples, output) {
    const report = [
        '# Branch workspace timings',
        '',
        'The owner worked with 132 products, 127 synthetic orders and two branches in a fresh PostgreSQL cluster. Each profile performed three passes. Each pass reviewed a separate pending transfer, changed branch scope, switched pages, saved a unique private draft and read it back. No real funds, customers or external services were involved.',
        '',
        'The desktop viewport measured 1440 × 940. The emulated phone used touch at 390 × 844, 4× CPU slowdown, 80 ms latency, 10 Mbps down and 3 Mbps up. Branch choices used the keyboard. The production application used its default rendering policy. Chromium ran headless, with request routing restricted to loopback and no browser HTTP cache. Network emulation and software rendering do not reproduce a specific handset.',
        '',
        'Values are milliseconds. For each 30-sample filter row, cells show nearest-rank p50 / p95. Other rows list the three individual observations in pass order. Percentiles for those workflows are unverified.',
        '',
        '| Width | Action | Count | Local | Disabled button | Request | PHP | Response start | Transfer | Complete |',
        '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ]
    for (const width of [1440, 390]) {
        for (const action of new Set(samples.map((r) => r.action))) {
            const group = samples.filter((r) => r.width === width && r.action === action)
            const stats = (key) => {
                const values = group.map((r) => r[key])
                if (values.some((v) => v == null)) return '—'
                if (values.length < 30) return values.join(', ')
                values.sort((a, b) => a - b)
                return [0.5, 0.95].map((p) => values[Math.ceil(values.length * p) - 1]).join(' / ')
            }
            const cells = ['local', 'pending', 'request', 'server', 'ttfb', 'transfer', 'total'].map(stats)
            report.push('| ' + [width, action, group.length, ...cells].join(' | ') + ' |')
        }
    }
    report.push(
        '',
        'Local is the interval from a trusted pointerdown or keydown to the second animation callback. Disabled button counts from the same input through two callbacks after the submitted button became disabled. A dash means that transition was absent or the series incomplete. Complete runs to the second callback following Inertia completion. Result assertions are separate. These estimates do not identify the first presented frame containing meaningful feedback, so the 100 ms acceptance target remains unverified by this check.',
        '',
        'Request uses the start of the first fetch or XHR resource after the input. PHP sums application request time through shutdown, including a redirected desk page. Response start and transfer use browser resource timing from request initiation to first byte and first byte to final byte respectively. PHP time overlaps the browser wait and must not be added to it.',
        '',
        '[Timing samples](timings.json) · [Initial run](initial.json) · [Large screen captures](index.md) · [Route coverage](../../../glass-coverage.md)',
        '',
    )
    await writeFile(output + 'timings.md', report.join('\n'))
}

export async function workspace({
    browser,
    baseURL,
    password,
    data,
    smoke,
    output,
    read,
    visit,
    field,
    button,
    modal,
    capture,
    pages,
    checks,
}) {
    assert(data.products > 100 && data.orders > 100)
    const samples = []
    const summary = () =>
        writeFile(
            output + 'timings.json',
            JSON.stringify(
                {
                    products: data.products,
                    orders: data.orders,
                    build: data.manifest,
                    browser: browser.version(),
                    samples,
                },
                null,
                2,
            ) + '\n',
        )
    const journal = async () =>
        (await read('timings.jsonl'))
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line))
    for (const mobile of [false, true]) {
        const width = mobile ? 390 : 1440
        const page = await browser.newPage({
            baseURL,
            viewport: { width, height: mobile ? 844 : 940 },
            hasTouch: mobile,
            isMobile: mobile,
        })
        pages.set('owner', page)
        page.setDefaultTimeout(15000)
        await page.route('**/*', (r) =>
            new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort(),
        )
        page.on('pageerror', (err) => {
            throw err
        })
        await visit(page, '/staff/login')
        await field(page, 'email').fill('owner@example.test')
        await field(page, 'password').fill(password)
        await page.locator('form button[type=submit]').first().click()
        await page.waitForURL('**/admin')
        const cdp = await page.context().newCDPSession(page)
        if (mobile) {
            await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
            await cdp.send('Network.enable')
            await cdp.send('Network.emulateNetworkConditions', {
                offline: false,
                latency: 80,
                downloadThroughput: 1250000,
                uploadThroughput: 375000,
            })
        }
        const click = (loc) => (mobile ? loc.tap() : loc.click())
        const shot = async (id) => {
            if (!smoke) await capture(page, id, [width])
        }
        let pass = 0
        // The start event is real browser input. Two animation callbacks bound a rendering opportunity,
        // not an observed presentation. Inertia finish includes redirects after a successful write.
        async function measure(action, control, key) {
            await control.scrollIntoViewIfNeeded()
            const offset = (await journal()).length
            await page.evaluate(
                (event) => {
                    performance.clearResourceTimings()
                    const probe = (window.probe = {})
                    const afterPaint = () =>
                        new Promise((done) =>
                            requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now()))),
                        )
                    document.addEventListener(
                        event,
                        (e) => {
                            if (!e.isTrusted) return
                            probe.start = e.timeStamp
                            afterPaint().then((v) => (probe.local = v))
                            const target = e.target.closest('button')
                            if (target) {
                                const observer = new MutationObserver(() => {
                                    if (!target.disabled) return
                                    observer.disconnect()
                                    afterPaint().then((v) => (probe.pending = v))
                                })
                                observer.observe(target, { attributeFilter: ['disabled'] })
                                document.addEventListener('inertia:finish', () => observer.disconnect(), {
                                    once: true,
                                })
                            }
                        },
                        { capture: true, once: true },
                    )
                    document.addEventListener(
                        'inertia:finish',
                        () => {
                            afterPaint().then((v) => (probe.end = v))
                        },
                        { once: true },
                    )
                },
                key ? 'keydown' : 'pointerdown',
            )
            if (key) await control.press(key)
            else await click(control)
            await page.waitForFunction(() => window.probe?.end && window.probe.local)
            const ms = await page.evaluate(() => {
                const { start, local, end, pending } = window.probe
                const r = performance
                    .getEntriesByType('resource')
                    .find(
                        (e) => ['fetch', 'xmlhttprequest'].includes(e.initiatorType) && e.startTime >= start,
                    )
                if (!r) return null
                return {
                    local: Math.round(local - start),
                    pending: pending ? Math.round(pending - start) : null,
                    request: Math.round(r.startTime - start),
                    ttfb: Math.round(r.responseStart - r.startTime),
                    transfer: Math.round(r.responseEnd - r.responseStart),
                    total: Math.round(end - start),
                }
            })
            assert(ms, 'Missing timing for ' + action)
            const rows = (await journal()).slice(offset).filter((e) => e.path.startsWith('/admin'))
            const server = rows.length ? Math.round(rows.reduce((a, r) => a + r.ms, 0)) : null
            samples.push({ width, pass, action, ...ms, server })
        }
        const picker = page.getByLabel('Working branch')
        const next = page.getByRole('link', { name: 'Next', exact: true }).first()
        for (pass = 1; pass <= (smoke ? 1 : 3); pass++) {
            console.log('Workspace', width, 'pass', pass)
            await visit(page, '/admin')
            await measure('all branches', picker, 'Home')
            assert.equal(await picker.inputValue(), 'all')
            await measure('one branch', picker, 'ArrowDown')
            assert.equal(await picker.inputValue(), String(data.branch))
            await measure('open order', page.locator('.stage-order').first())
            await page.locator('.order-flow').first().waitFor()
            await visit(page, '/admin/orders')
            assert.equal(await page.locator('.order-flow').count(), 10)
            const id = await page.locator('.order-flow').first().getAttribute('id')
            if (pass === 1) await shot('queue')
            await measure('next orders', next)
            assert.notEqual(await page.locator('.order-flow').first().getAttribute('id'), id)
            await visit(page, '/admin/inventory')
            if (pass === 1) await shot('inventory')
            await measure('next stock', next)
            assert(new URL(page.url()).searchParams.has('page'))
            for (let i = 0; i < (smoke ? 2 : 10); i++) {
                const query = i % 2 ? 'SAMPLE-' : 'SAMPLE-0'
                await field(page, 'q').fill(query)
                await measure('stock filter', button(page, 'Filter'))
                assert.equal(new URL(page.url()).searchParams.get('q'), query)
                const pager = await page.locator('nav[aria-label="Pages"]').first().textContent()
                assert(pager.includes((i % 2 ? '120' : '99') + ' records'))
            }
            await visit(page, '/admin/reports?type=orders')
            if (pass === 1) await shot('orders-report')
            await measure('next report', next)
            await field(page, 'q').fill('LU-TEST-1')
            await measure('report filter', button(page, 'Apply filters'))
            assert.equal(new URL(page.url()).searchParams.get('q'), 'LU-TEST-1')
            await visit(page, '/admin/orders?status=payments&q=LU-TEST-' + (7 + pass + (mobile ? 3 : 0)))
            await click(button(page, 'Start payment review'))
            await measure('start payment review', button(modal(page), 'Start payment review'))
            await modal(page).waitFor({ state: 'hidden' })
            await button(page, 'Verify transfer').waitFor()
            await visit(page, '/admin/settings')
            const promotion = 'Private test ' + width + ' ' + pass
            await field(page, 'promotion').fill(promotion)
            await measure('save draft', button(page, 'Save draft'))
            await page.getByText('Private draft saved.', { exact: true }).first().waitFor()
            await visit(page, '/admin/settings')
            assert.equal(await field(page, 'promotion').inputValue(), promotion)
            checks.push(
                'Saved private draft round trip, review, pagination, branches and filters at ' +
                    width +
                    ' pass ' +
                    pass,
            )
            await summary()
        }
        await page.close()
    }
    await timingTable(samples, output)
    console.log('Workspace samples', samples.length)
}
