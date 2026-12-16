// Writes synthetic payment records and uses one Tana unit on the disposable glass_e2e fixture.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const baseURL = process.env.SHOP_URL
const ownerEmail = process.env.SHOP_OWNER_EMAIL || 'owner@example.test'
const ownerPassword = process.env.SHOP_OWNER_PASSWORD
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL))
assert(process.env.SHOP_FIXTURE === 'glass_e2e' && ownerPassword)

const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--disable-webgl'] })
const s = await b.newPage({ baseURL, viewport: { width: 1370, height: 900 }, reducedMotion: 'reduce' })
const c = await b.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
})
const btn = (p, name) => p.getByRole('button', { name, exact: true }).first()
const text = (p, t) => p.getByText(t, { exact: true }).first()
const field = (p, name) => p.locator('[name="' + name + '"]').first()
const snapshot = async (p, name) => {
    if (process.env.SCREEN_DIR) await p.screenshot({ path: process.env.SCREEN_DIR + '/' + name + '.png' })
    assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        'Overflow: ' + name,
    )
}
const errors = []
for (const p of [s, c]) {
    p.setDefaultTimeout(7000)
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.url() + ' ' + r.status())
    })
}
async function act(p, name, fields = {}, attachment = false) {
    const section = p.locator('.order-flow').first()
    await btn(section, name).click()
    const modal = section.locator('dialog[open]')
    for (const [key, value] of Object.entries(fields)) {
        if (value === true) await field(modal, key).check()
        else await field(modal, key).fill(value)
    }
    if (attachment)
        await field(modal, 'evidence').setInputFiles({
            name: 'sample.pdf',
            mimeType: 'application/pdf',
            buffer: Buffer.from('%PDF-1.4\n% synthetic test\n%%EOF'),
        })
    await btn(modal, name).click()
    await modal.waitFor({ state: 'hidden' })
    console.log('OK', name)
}
try {
    await s.goto('/staff/login')
    await field(s, 'email').fill(ownerEmail)
    await field(s, 'password').fill(ownerPassword)
    await s.locator('.auth-card form button[type=submit]').click()
    await s.waitForURL('**/admin')
    await s.goto('/admin/payments')
    await s.getByRole('heading', { name: 'Receiving accounts' }).waitFor()
    if ((await btn(s, 'Deactivate').count()) === 0) {
        await field(s, 'holder').fill('Example Bank')
        await field(s, 'account').fill('0912345678')
        await field(s, 'instructions').fill('Test bank')
        await btn(s, 'Add and activate').click()
        await btn(s, 'Deactivate').waitFor()
    }
    await c.goto('/frames/1')
    await btn(c, 'Add to bag').click()
    await c.locator('dialog[open] a[href="/checkout"]').click()
    await c.waitForURL('**/login')
    await c.locator('.auth-switch a').click()
    const password = randomUUID()
    await field(c, 'name').fill('Order Test')
    await field(c, 'email').fill(randomUUID() + '@example.test')
    await field(c, 'password').fill(password)
    await field(c, 'password_confirmation').fill(password)
    await c.locator('.auth-card form button[type=submit]').click()
    await c.waitForURL('**/checkout')
    await btn(c, 'Continue to lenses').click()
    await btn(c, 'Contact & fulfillment').last().click()
    await c.locator('#pickup-phone').fill('0900000000')
    await snapshot(c, 'mobile-checkout')
    await btn(c, 'Review request').click()
    await btn(c, 'Send order request').click()
    await c.waitForURL('**/orders')
    await c.locator('.order-flow').first().waitFor()
    const number = await c.locator('.order-flow h2').first().innerText()
    await s.goto('/admin/orders?q=' + number)
    await snapshot(s, 'branch-orders')
    await act(s, 'Send revised quote', { 'charges[0][label]': 'Lens', charge: '5.55' })
    await c.reload()
    await snapshot(c, 'mobile-quote')
    await act(c, 'Accept quote')
    const ref = 'ORDER' + Date.now()
    const payment_date = new Date().toISOString().slice(0, 10)
    await act(c, 'Submit payment proof', { reference: ref, payment_date }, true)
    await s.reload()
    await act(s, 'Start payment review')
    await act(s, 'Verify transfer', {
        account: '0912345678',
        amount: '3255.55',
        payment_date,
        reference: ref,
        matched: true,
    })
    await act(s, 'Start preparation')
    await act(s, 'Mark ready', { checked: true })
    await c.reload()
    await snapshot(c, 'mobile-ready')
    const code = (
        await c
            .getByText(/Pickup code ·/)
            .first()
            .textContent()
    ).split(' · ')[1]
    await act(s, 'Record handover', { code, collector: 'Example customer', checked: true })
    await c.reload()
    await c
        .getByText(/Collected by customer/)
        .first()
        .waitFor()
    await act(c, 'Request refund', { reason: 'Partial', amount: '1.25' })
    await s.reload()
    await act(s, 'Approve refund', { reason: 'Approved' })
    await act(s, 'Record repayment', { reference: 'RF' + ref }, true)
    await act(s, 'Verify repayment', { amount: '1.25', reference: 'RF' + ref, matched: true })
    await c.reload()
    await text(c, 'Partially refunded').waitFor()
    assert.deepEqual(errors, [])
    console.log('OK workflow complete')
} finally {
    await b.close()
}
