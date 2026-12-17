import { execFileSync } from 'node:child_process'
const version = execFileSync('php', [
    '-r',
    "echo hash_file('xxh128','public/build/manifest.json');",
]).toString()
// Run only against the local, disposable browser fixture. This creates test orders.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const baseURL = process.env.SHOP_URL
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) && process.env.SHOP_FIXTURE === 'glass_e2e')
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] })
const errors = []
const client = async (width = 1440) => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: width < 500 ? 844 : 900 } })
    page.setDefaultTimeout(7000)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('response', (r) => {
        if (r.status() >= 500) errors.push(r.url() + ' ' + r.status())
    })
    return page
}
async function mutate(page, url, data, method = 'POST') {
    const token = (await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN').value
    return page.request.fetch(url, {
        method,
        data,
        headers: { Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token) },
        maxRedirects: 0,
    })
}
const props = async (p, url) => {
    const r = await p.request.get(url, { headers: { 'X-Inertia': 'true', 'X-Inertia-Version': version } })
    assert.equal(r.status(), 200, url)
    return (await r.json()).props
}
try {
    const owner = await client()
    await owner.goto('/staff/login')
    await owner.fill('#email', process.env.SHOP_OWNER_EMAIL || 'owner@example.test')
    await owner.fill('#password', process.env.SHOP_OWNER_PASSWORD)
    await owner.click('form button[type=submit]')
    await owner.waitForURL('**/admin')
    for (const width of process.env.QUICK ? [] : [1440, 820, 390]) {
        await owner.setViewportSize({ width, height: width === 390 ? 844 : 900 })
        for (const path of [
            'admin',
            'admin/inventory',
            'admin/reports',
            'admin/access',
            'admin/orders',
            'admin/settings',
            'admin/catalog',
            'admin/customers',
            'admin/activity',
            'admin/discovery',
            'admin/payments',
            'account',
            'notifications',
        ]) {
            const response = await owner.goto('/' + path)
            assert.equal(response.status(), 200, path)
            await owner.waitForSelector('main h1')
            const overflow = await owner.evaluate(() =>
                [...document.querySelectorAll('main,.desk,.panel,.desk form')]
                    .filter((e) => e.scrollWidth > e.clientWidth + 3)
                    .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
            )
            assert.deepEqual(overflow, [], path + ' ' + width)
            if (process.env.SCREEN_DIR)
                await owner.screenshot({
                    path: process.env.SCREEN_DIR + '/' + path.replace('/', '-') + '-' + width + '.png',
                })
        }
    }
    await owner.goto('/admin/reports?type=low')
    await owner.waitForSelector('main h1')
    await owner.keyboard.press('Control+k')
    await owner.getByPlaceholder('View name').fill('Restock')
    await owner.getByRole('button', { name: 'Save view' }).click()
    await owner.getByRole('link', { name: 'Restock' }).waitFor()
    await owner.keyboard.press('Escape')
    console.log('Desktop, mobile and saved reports passed')
    await owner.setViewportSize({ width: 1440, height: 900 })
    await owner.goto('/admin/inventory?q=LU-010')
    await owner.getByRole('button', { name: 'Adjust', exact: true }).click()
    await owner.getByRole('combobox', { name: 'Movement' }).selectOption('count')
    await owner.getByLabel('Physical units counted').fill('1')
    await owner.getByLabel('Purchase or count reference').fill('Browser fixture')
    await owner.getByLabel('Reason', { exact: true }).fill('Race test')
    await owner.getByRole('button', { name: 'Save movement' }).click()
    await owner.getByText('Stock recorded.').waitFor()
    const frame = (await props(owner, '/admin/inventory?q=LU-010')).records.data[0]
    assert.equal(frame.available, 1)
    const submit = await Promise.all(
        [1440, 390].map(async (width) => {
            const p = await client(width)
            await p.goto('/')
            const updated = p.waitForResponse(
                (r) => r.url().includes('/bag/') && r.request().method() === 'PUT',
            )
            await p.locator('.tile').filter({ hasText: 'Rift' }).locator('.card-buy').click()
            await updated
            await p.locator('a[href="/checkout"]:visible').first().click()
            await p.waitForURL('**/login')
            await p.locator('.auth-switch a').click()
            await p.fill('#name', 'Test Shopper')
            await p.fill('#email', randomUUID() + '@example.test')
            const pw = randomUUID()
            await p.fill('#password', pw)
            await p.fill('#password_confirmation', pw)
            await p.click('form button[type=submit]')
            await p.waitForURL('**/checkout')
            for (const w of width === 1440 ? [1440, 820] : [390]) {
                await p.setViewportSize({ width: w, height: w === 390 ? 844 : 900 })
                await p.locator('main h1').first().waitFor()
                assert(
                    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                    'Checkout ' + w,
                )
            }
            const checkout = await props(p, '/checkout')
            assert.equal(checkout.items[0].quantity, 1)
            const data = {
                branch_id: checkout.branches[0].id,
                token: checkout.token,
                fulfillment: 'pickup',
                name: 'Test Shopper',
                phone: '0900000000',
            }
            return () => mutate(p, '/orders', data)
        }),
    )
    const results = await Promise.all(submit.map((send) => send()))
    const status = results.map((r) => r.status())
    assert.deepEqual([...status].sort(), [302, 422])
    const success = submit[status.indexOf(302)]
    assert.equal((await success()).status(), 302)
    const after = (await props(owner, '/admin/inventory?q=LU-010')).records.data[0]
    assert.deepEqual([after.physical, after.reserved, after.available], [1, 1, 0])
    const orders = (await props(owner, '/admin/orders?q=Test%20Shopper')).orders.filter(
        (o) => o.status === 'requested' && o.items.some((i) => i.frame_id === frame.id),
    )
    assert.equal(orders.length, 1)
    const order = orders[0]
    const release = () =>
        mutate(owner, '/admin/orders/' + order.id + '/reject', {
            branch_id: order.branch_id,
            revision: order.revision,
            reason: 'Test complete',
        })
    assert.equal((await release()).status(), 302)
    assert.equal((await release()).status(), 422)
    const stock = (await props(owner, '/admin/inventory?q=LU-010')).records.data[0]
    assert.deepEqual([stock.physical, stock.reserved, stock.available], [1, 0, 1])
    assert.deepEqual(errors, [])
    console.log(
        'Two guest bags, registration, checkout race',
        status,
        'retry, release and duplicate release passed',
    )
} finally {
    await browser.close()
}
