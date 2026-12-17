// Run through glass-upload.sh. Only timings, byte counts and status flags leave the browser.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { chromium } from 'playwright-core'

const { APP_URL: baseURL, DB_HOST, DB_DATABASE, LARAVEL_STORAGE_PATH, UPLOAD_PASSWORD } = process.env
assert(baseURL === 'http://127.0.0.1:8119' && UPLOAD_PASSWORD && DB_DATABASE === 'glass_upload')
assert(/^\/tmp\/tmp\.[A-Za-z0-9]+$/.test(DB_HOST) && LARAVEL_STORAGE_PATH === DB_HOST + '/storage')
function check(orders, payments) {
    execFileSync('php', ['scripts/glass-upload.php', 'check', String(orders), String(payments)])
}
check(0, 0)

// Forward exclusively to the throwaway PHP server. Interrupt the checkout after
// it commits and the upload while the browser is still sending its request body.
const posts = []
let fault = ''
const proxy = createServer((incoming, outgoing) => {
    if (incoming.headers.host !== '127.0.0.1:8119') return outgoing.destroy()
    const kind =
        incoming.method !== 'POST'
            ? ''
            : incoming.url === '/orders'
              ? 'checkout'
              : /^\/orders\/\d+\/pay$/.test(incoming.url)
                ? 'proof'
                : ''
    const event = { kind, bytes: 0 }
    if (kind) posts.push(event)
    const broken = kind && fault === kind
    if (broken) fault = ''
    const up = request({
        hostname: '127.0.0.1',
        port: 8120,
        method: incoming.method,
        path: incoming.url,
        headers: incoming.headers,
    })
    let sent
    up.on('finish', () => {
        sent = performance.now()
    })
    up.on('response', (reply) => {
        event.wait = performance.now() - sent
        event.status = reply.statusCode
        if (broken && kind === 'checkout') {
            reply.resume()
            return outgoing.destroy()
        }
        outgoing.writeHead(reply.statusCode, reply.headers)
        reply.pipe(outgoing)
    })
    up.on('error', () => outgoing.destroy())
    incoming.on('error', () => up.destroy())
    if (kind === 'proof')
        incoming.on('data', (buf) => {
            event.bytes += buf.length
            if (broken && event.bytes >= 98304) {
                incoming.unpipe(up)
                up.destroy()
                outgoing.destroy()
            }
        })
    incoming.pipe(up)
})
proxy.listen(8119, '127.0.0.1')
await once(proxy, 'listening')
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--disable-extensions'] })
const button = (scope, name) => scope.getByRole('button', { name, exact: true }).first()
const field = (scope, name) => scope.locator('[name="' + name + '"]').first()
const errors = []
const login = async (page, handle) => {
    page.setDefaultTimeout(16000)
    page.on('pageerror', () => errors.push('browser exception'))
    page.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.status())
    })
    await page.goto(handle === 'owner' ? '/staff/login' : '/login')
    await field(page, 'email').fill(handle + '@example.test')
    await field(page, 'password').fill(UPLOAD_PASSWORD)
    await page.locator('.auth-card button[type=submit]').click()
    await page.waitForURL(handle === 'owner' ? '**/admin' : baseURL + '/')
}
async function exercise(profile, n) {
    const mobile = profile === 'phone'
    const page = await browser.newPage({
        baseURL,
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        hasTouch: mobile,
        isMobile: mobile,
    })
    const staff = await browser.newPage({ baseURL })
    const cdp = await page.context().newCDPSession(page)
    await login(staff, 'owner')
    await login(page, profile)
    const click = (target) => (mobile ? target.tap() : target.click())
    const card = page.getByRole('article', { name: 'Tana', exact: true })
    await click(button(card, 'Add to bag'))
    await click(page.locator('dialog[open] a[href="/checkout"]'))
    await page.waitForURL('**/checkout')
    await click(button(page, 'Continue to lenses'))
    await click(button(page, 'Contact & fulfillment'))
    const phone = page.locator('#pickup-phone')
    await phone.fill('123')
    assert(await button(page, 'Review request').isDisabled())
    await phone.fill('0900000000')
    await click(button(page, 'Review request'))
    const send = button(page, 'Send order request')
    await send.waitFor()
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
    async function submit(kind, trigger, interrupt) {
        const old = posts.length
        fault = interrupt ? kind : ''
        await trigger.scrollIntoViewIfNeeded()
        await trigger.evaluate(
            (b, { kind, interrupt }) => {
                const form = b.form
                const obs = (window.sample = { progress: false })
                const seen = (key) => {
                    if (obs[key] !== undefined) return
                    obs[key] = null
                    requestAnimationFrame(() =>
                        requestAnimationFrame(() => {
                            obs[key] = performance.now() - obs.start
                        }),
                    )
                }
                b.addEventListener(
                    'pointerdown',
                    (event) => {
                        if (!event.isTrusted) return
                        obs.start = event.timeStamp
                        const watch = new MutationObserver(() => {
                            const busy = form.getAttribute('aria-busy') === 'true'
                            if (busy && b.disabled) seen('busy')
                            if (form.querySelector('progress')) obs.progress = true
                            if (
                                (interrupt &&
                                    !busy &&
                                    document.querySelector('.visit-error,dialog[open] [role="alert"]')) ||
                                (!interrupt && !form.isConnected && document.querySelector('.order-flow'))
                            ) {
                                seen('result')
                                watch.disconnect()
                            }
                        })
                        watch.observe(document.body, { subtree: true, attributes: true, childList: true })
                    },
                    { once: true },
                )
            },
            { kind, interrupt },
        )
        if (mobile) {
            const { x, y, width, height } = await trigger.boundingBox()
            for (let i = 0; i < 2; i++) await page.touchscreen.tap(x + width / 2, y + height / 2)
        } else await trigger.dblclick()
        await page.waitForFunction(() => typeof sample.result === 'number' && typeof sample.busy === 'number')
        const stats = await page.evaluate(() => {
            const r = performance
                .getEntriesByType('resource')
                .find((r) => r.startTime >= sample.start && r.initiatorType === 'xmlhttprequest')
            const transfer = r?.responseStart > 0 ? r.responseEnd - r.responseStart : null
            return {
                ...sample,
                start: r ? r.startTime - sample.start : null,
                transfer,
                inline: !!document.querySelector('dialog[open] [role="alert"]'),
            }
        })
        assert.equal(posts.length, old + 1, 'Double action sent an extra POST')
        const req = posts.at(-1)
        assert.equal(req.kind, kind)
        if (!interrupt || kind === 'checkout') assert([302, 303].includes(req.status))
        if (kind === 'proof' && interrupt) assert(req.bytes >= 98304 && req.bytes < 524288)
        console.log(
            profile,
            kind,
            interrupt ? 'interrupted' : 'retry',
            JSON.stringify({ ...stats, wait: req.wait }, (_, v) =>
                typeof v === 'number' ? Math.round(v * 10) / 10 : v,
            ),
        )
    }
    await submit('checkout', send, true)
    check(n, n - 1)
    assert(await send.isEnabled())
    await submit('checkout', send, false)
    await page.waitForURL('**/orders')
    check(n, n - 1)
    assert.equal(await page.locator('.order-flow').count(), 1)
    const number = await page.locator('.order-flow h2').first().innerText()
    await staff.goto('/admin/orders?q=' + encodeURIComponent(number))
    await button(staff, 'Accept order').click()
    await button(staff.locator('dialog[open]'), 'Accept order').click()
    await staff.locator('dialog[open]').waitFor({ state: 'hidden' })
    await page.reload()
    const label = 'Submit payment proof'
    await click(button(page, label))
    const modal = page.locator('dialog[open]')
    const ref = 'SAMPLE' + profile
    await field(modal, 'reference').fill(ref)
    await field(modal, 'payment_date').fill(new Date().toISOString().slice(0, 10))
    const receipt = Buffer.from('%PDF-1.4\n% synthetic ' + profile + '\n' + ' '.repeat(524288) + '\n%%EOF')
    await field(modal, 'evidence').setInputFiles({
        name: 'sample.pdf',
        mimeType: 'application/pdf',
        buffer: receipt,
    })
    const upload = button(modal, label)
    await submit('proof', upload, true)
    check(n, n - 1)
    assert(await upload.isEnabled())
    assert((await field(modal, 'reference').inputValue()) === ref)
    assert.equal(await field(modal, 'evidence').evaluate((el) => el.files[0]?.size), receipt.length)
    await submit('proof', upload, false)
    await page.getByText('Proof submitted', { exact: true }).first().waitFor()
    check(n, n)
    assert.equal(await page.locator('.order-flow a[href*="/files/payments/"]').count(), 1)
    await page.close()
    await staff.close()
}
try {
    console.log('Chromium', browser.version())
    await exercise('desktop', 1)
    await exercise('phone', 2)
    assert.deepEqual(errors, [])
    console.log(
        'Both profiles passed. One order, reservation and submitted proof per shopper. No funds credited.',
    )
} finally {
    await browser.close()
    proxy.closeAllConnections()
    proxy.close()
}
