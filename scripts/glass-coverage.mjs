// Run via glass-coverage.sh. Browser traffic is confined to the verified loopback server.
import { chromium } from 'playwright-core'
import QRCode from 'qrcode'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const phase = process.argv[2]
const { APP_URL: baseURL, DB_HOST: fixture, COVERAGE_PASSWORD: password } = process.env
assert(['before', 'after', 'large'].includes(phase))
assert.equal(baseURL, 'http://127.0.0.1:8106')
assert(password && /^\/tmp\/tmp\.[A-Za-z0-9]+$/.test(fixture))
const smoke = process.env.COVERAGE_SMOKE === '1'
const output = smoke
    ? fixture + '/capture/'
    : fileURLToPath(new URL('../docs/glass/coverage/' + phase + '/', import.meta.url))
const read = (name) => readFile(fixture + '/' + name, 'utf8')
const data = JSON.parse(await read('fixture.json'))
const routes = JSON.parse(await read('routes.json')).map(({ method, uri, middleware }) => ({
    method,
    uri: '/' + (uri === '/' ? '' : uri),
    middleware,
}))
const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: [
        phase === 'large' ? '--enable-unsafe-swiftshader' : '--disable-webgl',
        '--disable-background-networking',
    ],
})
const rows = []
const failures = []
const checks = []
const pages = new Map()
const profiles = [1440, 390, 768]
const builds = [data.manifest]
const resize = (p, width) =>
    p.setViewportSize({ width, height: width < 500 ? 844 : width < 900 ? 1024 : 940 })
const field = (p, name) => p.locator('[name="' + name + '"]').first()
const button = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' }).first()
const modal = (p) => p.locator('dialog[open], [role="dialog"]:visible').last()
const round = (v) => Math.round(v)
const persist = () =>
    writeFile(
        output + 'coverage.json',
        JSON.stringify(
            {
                builds,
                browser: browser.version(),
                profiles,
                routes,
                rows,
                checks: [...new Set(checks)],
                failures,
            },
            null,
            2,
        ) + '\n',
    )
async function visit(p, path, expected = 200) {
    const response = await p.goto(path, { waitUntil: 'domcontentloaded' })
    assert.equal(response.status(), expected, 'GET ' + path + ' returned ' + response.status())
    await p.waitForFunction(
        () => !document.querySelector('#app') || !!document.querySelector('#app > :not(script)'),
    )
    if (await p.locator('#app').count()) {
        await p.waitForFunction(() =>
            Object.keys(document.getElementById('app')).some((key) => key.startsWith('__reactContainer')),
        )
    }
    await p.waitForLoadState('load')
    if (phase !== 'before' && (await p.locator('.workspace').count()))
        await p.locator('.desk-rail .desk-tools').first().waitFor()
}
async function session(role) {
    if (pages.has(role)) return pages.get(role)
    const context = await browser.newContext({
        baseURL,
        reducedMotion: 'reduce',
        viewport: { width: 1440, height: 940 },
    })
    const p = await context.newPage()
    pages.set(role, p)
    p.setDefaultTimeout(15000)
    p.on('pageerror', (error) => failures.push([role, 'script', error.message.slice(0, 150)]))
    p.on('console', (message) => {
        // HTTP failures are checked separately, including explicit error-page expectations.
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource'))
            failures.push([role, 'console error', new URL(p.url()).pathname])
    })
    p.on('response', (response) => {
        if (response.status() >= 400 && response.request().resourceType() !== 'document')
            failures.push([role, 'response', response.status(), new URL(response.url()).pathname])
    })
    await p.route('**/*', (route) =>
        new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort(),
    )
    if (role !== 'guest') {
        const customer = ['customer', 'other'].includes(role)
        await visit(p, customer ? '/login' : '/staff/login')
        await field(p, 'email').fill(role + '@example.test')
        await field(p, 'password').fill(password)
        await p.locator('form button[type=submit]').first().click()
        await p.waitForURL(baseURL + (customer ? '/' : '/admin'))
        checks.push(role + ' sign-in')
    }
    return p
}
async function capture(p, id, widths = profiles, fullPage = true) {
    const role = [...pages.entries()].find(([, page]) => page === p)[0]
    for (const width of smoke ? [widths[0]] : widths) {
        if (smoke) {
            await resize(p, width)
            continue
        }
        await resize(p, width)
        if (fullPage) await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
        if (id.startsWith('preview-')) await modal(p).locator('.config-preview').waitFor()
        if (id === 'proof-error') await modal(p).locator('[role=alert]').first().scrollIntoViewIfNeeded()
        const metrics = await p.evaluate(async () => {
            await document.fonts.ready
            for (const image of document.images) if (image.loading === 'lazy') image.loading = 'eager'
            await Promise.all([...document.images].map((image) => image.decode().catch(() => {})))
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
            const nav = performance.getEntriesByType('navigation')[0]
            const unlabeled = [...document.querySelectorAll('input,select,textarea')]
                .filter(
                    (element) =>
                        element.getClientRects().length &&
                        element.type !== 'hidden' &&
                        !element.labels?.length &&
                        !element.hasAttribute('aria-label') &&
                        !element.hasAttribute('aria-labelledby'),
                )
                .map((element) => element.name || element.type)
            return {
                height: document.documentElement.scrollHeight,
                overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
                broken: [...document.images].filter((image) => image.src && !image.naturalWidth).length,
                ...(unlabeled.length ? { unlabeled } : {}),
                ttfb: nav?.responseStart || 0,
                dom: nav?.domContentLoadedEventEnd || 0,
            }
        })
        const image = id + '-' + width + '.jpg'
        if (id === 'quick-view') {
            const visible = await button(modal(p), 'Add to bag').evaluate((element) => {
                const box = element.getBoundingClientRect()
                const x = box.left + box.width / 2
                return [box.top + 3, box.bottom - 3].every((y) =>
                    element.contains(document.elementFromPoint(x, y)),
                )
            })
            console.log('Quick view button fully visible', width, visible)
        }
        await p.screenshot({
            path: output + image,
            quality: 80,
            type: 'jpeg',
            fullPage,
            animations: 'disabled',
            // Keep codes out of evidence without drawing masks on top of open dialogs.
            style: '[aria-label="Single-use pickup code"], [aria-label="Single-use pickup code"] + strong {visibility:hidden!important}',
        })
        const focus = phase === 'after' ? await focusEstimate(p) : null
        const duplicate = rows.findIndex((r) => r.image === image)
        if (duplicate >= 0) rows.splice(duplicate, 1)
        rows.push({
            id,
            role,
            width,
            image,
            focus,
            ...metrics,
            ttfb: round(metrics.ttfb),
            dom: round(metrics.dom),
        })
        if (metrics.overflow || metrics.broken || metrics.unlabeled) console.warn('Review', image, metrics)
    }
    console.log('Captured', id)
    await persist()
}
async function screen(role, id, path, widths = profiles, expected = 200) {
    const p = await session(role)
    await resize(p, widths[0])
    await visit(p, path, expected)
    await capture(p, id, widths)
    return p
}
async function primary() {
    await screen('guest', 'home', '/', [1440, 390, 768, 360, 1024])
    await screen('guest', 'product', '/products/' + data.product)
    const c = await session('customer')
    await visit(c, '/frames/1')
    await button(c, 'Add to bag').click()
    await modal(c).waitFor()
    await capture(c, 'mini-bag', profiles, false)
    await screen('customer', 'bag', '/bag')
    await screen('customer', 'checkout', '/checkout')
    await screen('customer', 'customer-dashboard', '/account')
    await screen('customer', 'customer-orders', '/orders?q=LU-TEST-2')
    await screen('cashier', 'payment-queue', '/admin/orders?status=payments')
    await screen('optician', 'optical-queue', '/admin/orders?status=optical')
    await screen('inventory', 'inventory', '/admin/inventory')
    await screen('owner', 'settings', '/admin/settings')
    await screen('owner', 'owner-dashboard', '/admin')
    await screen('owner', 'payments', '/admin/payments')
    await screen('owner', 'report-sales', '/admin/reports?type=sales')
    await screen('owner', 'catalog', '/admin/catalog')
    await screen('owner', 'discovery', '/admin/discovery')
    await screen('owner', 'access', '/admin/access')
    await screen('guest', 'login', '/login')
    await screen('guest', 'branches', '/branches')
    await screen('customer', 'receipt', '/orders/1/receipts/' + data.receipt)
    await screen('customer', 'invoice', '/orders/1/invoice')
}

async function dialog(p, name, id, widths = profiles) {
    const trigger = button(p, name)
    await trigger.click()
    await modal(p).waitFor()
    await capture(p, id, widths, false)
    await p.keyboard.press('Escape')
    await modal(p).waitFor({ state: 'hidden' })
    if (await trigger.isVisible()) {
        assert(await trigger.evaluate((e) => e === document.activeElement), id + ' focus did not return')
        checks.push(id + ' Escape and focus restoration')
    }
}

async function storefront() {
    const g = await session('guest')
    for (const section of [
        'frames',
        'collections',
        'about',
        'sizing',
        'services',
        'faq',
        'policies',
        'contact',
    ])
        await screen('guest', section, '/' + section)
    await screen('guest', 'collection', '/collections/' + data.collection)
    await screen('guest', 'branch', '/branches/' + data.branch)
    if (process.env.COVERAGE_GROUP) await screen('guest', 'home', '/', [1440, 390, 768, 360, 1024])
    await screen('guest', 'bag-empty', '/bag')
    await screen('guest', 'saved-empty', '/saved')
    await screen('guest', 'results', '/?shape=square&sort=asc')
    await screen('guest', 'no-results', '/?q=not-in-shop')
    await visit(g, '/')
    await dialog(g, 'Account and navigation', 'menu')
    await resize(g, 390)
    await dialog(g, 'Filters', 'filters', [390, 360])
    await dialog(g, 'Quick view Tana', 'quick-view')
    await dialog(g, 'Size guide', 'size-guide')
    await button(g, 'Compare Tana').click()
    await button(g, 'Compare Saba').click()
    await dialog(g, 'Compare now', 'compare')
    await button(g, /^Save to favorites.*Tana/).click()
    await g.locator('.save-frame[aria-pressed=true]').first().waitFor()
    await screen('guest', 'saved', '/saved')
    assert(await g.getByText('Tana', { exact: true }).count())
    checks.push('Favorites survive a direct navigation')
    await visit(g, '/')
    await g.emulateMedia({ forcedColors: 'active' })
    await capture(g, 'high-contrast', [390, 1440])
    await g.emulateMedia({ forcedColors: 'none' })
    // Doubling CSS zoom tests reflow without modifying user browser preferences.
    await g.evaluate(() => (document.body.style.zoom = '2'))
    await capture(g, 'zoom-200', [1440])
    const raw = await (await g.request.get('/products/' + data.product)).text()
    assert(
        raw.includes('application/ld+json') &&
            raw.includes('Tana') &&
            raw.includes('og:title') &&
            raw.includes('canonical'),
    )
    assert(!raw.includes('LU-TEST-') && !raw.includes('customer@example.test'))
    const robots = await (await g.request.get('/robots.txt')).text()
    for (const bot of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'GPTBot']) assert(robots.includes(bot))
    const xml = await (await g.request.get('/sitemap.xml')).text()
    assert(!xml.includes('<loc>'))
    checks.push('Public initial HTML, local indexing off, four crawler groups')
}
async function drawer() {
    const owner = await session('owner')
    await visit(owner, '/admin')
    await resize(owner, 390)
    await dialog(owner, 'Open shop desk navigation', 'desk-menu', [390, 768])
}
async function identity() {
    for (const [id, path] of Object.entries({
        register: '/register',
        'staff-login': '/staff/login',
        'staff-activate': '/staff/activate',
        forgot: '/forgot-password',
        reset: '/reset-password',
    }))
        await screen('guest', id, path)
    await screen('customer', 'messages', '/notifications')
    await screen('owner', 'staff-messages', '/notifications')
    await screen('owner', 'staff-account', '/account')
    await screen('other', 'no-orders', '/orders')
    await screen('guest', 'missing', '/missing-coverage-page', profiles, 404)
    await screen('customer', 'denied', '/admin', profiles, 403)
    for (const [role, path, status] of [
        ['cashier', '/orders/3/prescription', 403],
        ['optician', '/orders/3/prescription', 200],
        ['other', '/orders/1/receipts/' + data.receipt, 403],
        ['other', '/orders/1/invoice', 403],
        ['cashier', '/admin/reports/export?type=valuation', 403],
        ['inventory', '/admin/orders', 403],
        ['optician', '/orders/2/files/payments/2', 403],
        ['cashier', '/orders/2/files/payments/2', 200],
        ['manager', '/admin/payments', 403],
        ['sales', '/admin/discovery', 403],
        ['owner', '/admin/discovery/sitemap', 200],
    ]) {
        const p = await session(role)
        const response = await p.request.get(path)
        assert.equal(response.status(), status, role + ' permission test')
        if (status === 200 && path.includes('/orders/'))
            assert(response.headers()['cache-control'].includes('no-store'))
        checks.push(role + ' ' + path.replace(/\d+/g, '{id}') + ' ' + status)
    }
    const owner = await session('owner')
    const csv = await owner.request.get('/admin/reports/export?type=sales&q=LU-TEST-1')
    assert.equal(csv.status(), 200)
    const lines = (await csv.text()).trim().split('\n')
    assert.equal(lines.length, 2)
    assert(lines[1].includes('2950.00') && lines[1].includes('LU-TEST-1') && lines[1].includes('ETB'))
    checks.push('Authorized filtered sales CSV matches the handover')
    const g = await session('guest')
    for (const id of [
        'error-403',
        'error-404',
        'error-419',
        'error-429',
        'error-500',
        'error-503',
        'account',
        'update',
    ]) {
        await g.setContent(await read(id + '.html'))
        await capture(g, id.startsWith('error-') ? id : 'mail-' + id)
    }
}
async function checkout() {
    const p = await session('customer')
    await visit(p, '/checkout')
    if (new URL(p.url()).pathname !== '/checkout') {
        await visit(p, '/frames/1')
        await button(p, 'Add to bag').click()
        await modal(p).waitFor()
        await visit(p, '/checkout')
    }
    await button(p, 'Continue to lenses').click()
    await capture(p, 'checkout-lenses')
    await button(p, 'Enter manually').click()
    await capture(p, 'prescription-manual')
    await dialog(p, 'How to measure PD', 'pd-help')
    await button(p, 'Upload file').click()
    await p.getByRole('button', { name: 'Contact & fulfillment', exact: true }).last().click()
    await p.locator('#pickup-phone').fill('0900000000')
    await capture(p, 'checkout-contact')
    await p.locator('[name=fulfillment][value=delivery]').check()
    await capture(p, 'checkout-delivery')
    await p.locator('[name=fulfillment][value=pickup]').check()
    await button(p, 'Review request').click()
    await capture(p, 'checkout-review')
    await screen('customer', 'customer-history', '/orders?status=past')
    await p.locator('.order-flow summary').first().click()
    await capture(p, 'timeline')
    await screen('customer', 'quote', '/orders?q=LU-TEST-4')
    await dialog(p, 'Accept quote', 'accept-quote')
    await dialog(p, 'Request correction', 'quote-correction')
    await dialog(p, 'Decline quote', 'decline-quote')
    await screen('customer', 'ready', '/orders?q=LU-TEST-7')
    await dialog(p, 'Request cancellation', 'request-cancel')
    await screen('customer', 'customer-active', '/orders?status=active')
}
async function staff() {
    for (const role of ['sales', 'cashier', 'optician', 'manager', 'inventory'])
        await screen(role, role + '-dashboard', '/admin')
    const owner = await screen('owner', 'customers', '/admin/customers')
    await screen('owner', 'customer-detail', '/admin/orders?customer=2')
    await screen('owner', 'activity', '/admin/activity')
    await screen('manager', 'branch-overrides', '/admin/settings')
    await screen('inventory', 'low-stock', '/admin/inventory?filter=low')
    const p = await screen('inventory', 'stock-filter', '/admin/inventory?q=LU-001')
    await p.locator('summary').filter({ hasText: 'Suppliers' }).click()
    await button(p, 'Adjust').click()
    await capture(p, 'stock-adjust')
    await button(p, 'Transfer').click()
    await capture(p, 'stock-transfer')
    await screen('owner', 'catalog-new', '/admin/catalog?new=1')
    await screen('owner', 'catalog-edit', '/admin/catalog?edit=1')
    await screen('owner', 'catalog-preview', '/admin/catalog/preview/1')
    await visit(owner, '/admin/access')
    await owner.getByText('Invite a staff member').first().click()
    await owner
        .getByRole('group', { name: /active branch/ })
        .getByLabel('Cashier')
        .first()
        .check()
    await capture(owner, 'invite')
    await owner
        .locator('summary')
        .filter({ hasText: /Sample Cashier/ })
        .first()
        .click()
    await capture(owner, 'member')
    await button(owner, 'Roles').click()
    await capture(owner, 'roles')
    await button(owner, 'Create role').click()
    await capture(owner, 'role-new')
    await button(owner, 'Cancel').click()
    await button(owner, 'Edit').click()
    await capture(owner, 'role-edit')
    await button(owner, 'Branches').click()
    await capture(owner, 'branch-edit')
    await button(owner, 'History').click()
    await capture(owner, 'access-history')
    const reportTypes = [
        'orders',
        'products',
        'branches',
        'payments',
        'outstanding',
        'refunds',
        'stock',
        'valuation',
        'low',
        'movements',
        'activity',
    ]
    for (const type of reportTypes) await screen('owner', 'report-' + type, '/admin/reports?type=' + type)
    await dialog(owner, 'Quick navigation and saved views', 'quick-navigation')
    await owner.getByLabel('Working branch').selectOption('all')
    await owner.waitForURL('**/admin')
    await capture(owner, 'owner-all')
    await screen('owner', 'report-all', '/admin/reports?type=branches')
    await owner.getByLabel('Working branch').selectOption(String(data.branch))
    await owner.waitForURL('**/admin')
    checks.push('Switch to consolidated view and return to branch')
}
async function settings() {
    const p = await session('owner')
    await visit(p, '/admin/settings')
    const peer = await p.context().newPage()
    pages.set('owner, second tab', peer)
    await peer.route('**/*', (r) =>
        new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort(),
    )
    await visit(peer, '/admin/settings')
    await field(peer, 'promotion').fill('Second tab draft')
    await button(p, 'Preview').click()
    for (const mode of ['Desktop', 'Mobile', 'Email', 'Print']) {
        await button(modal(p), mode).click()
        await capture(p, 'preview-' + mode.toLowerCase(), profiles, false)
    }
    await p.keyboard.press('Escape')
    await modal(p).waitFor({ state: 'hidden' })
    await field(p, 'promotion').fill('New summer collection')
    await button(p, 'Save draft').click()
    await p.getByText('Private draft saved.', { exact: true }).first().waitFor()
    await capture(p, 'draft')
    await button(p, 'Save storefront').click()
    await p.getByText('Storefront updated.', { exact: true }).first().waitFor()
    await dialog(p, /^Compare/, 'settings-revision')
    await button(peer, 'Save draft').click()
    await peer
        .getByText(/Another editor saved changes/)
        .first()
        .waitFor()
    assert.equal(await field(peer, 'promotion').inputValue(), 'Second tab draft')
    await capture(peer, 'settings-conflict')
    await peer.close()
    pages.delete('owner, second tab')
    checks.push('Stale second tab retained edits while the published change was preserved')
    await visit(p, '/admin/discovery')
    for (const section of [
        'Published page health',
        'Public questions',
        'Permanent redirects',
        'Verification',
    ]) {
        const details = p.locator('summary').filter({ hasText: section }).first()
        await details.click()
        await capture(p, 'seo-' + section.split(' ')[0].toLowerCase())
        await details.click()
    }
    checks.push('Draft, publication and historical comparison')
}
async function extras() {
    const p = await session('owner')
    await visit(p, '/admin/payments')
    const form = p.locator('#new-method')
    await field(form, 'holder').fill('Sample Company')
    await field(form, 'account').fill('00009999')
    await field(form, 'instructions').fill('Example destination for a local test.')
    await field(form, 'qr').setInputFiles({
        name: 'example.png',
        mimeType: 'image/png',
        buffer: await QRCode.toBuffer('Synthetic demonstration only'),
    })
    await capture(p, 'payment-qr')
    await button(form, 'Add and activate').click()
    const destination = p.locator('form').filter({ hasText: 'Sample Company' }).first()
    await button(destination, 'Deactivate').click()
    await button(destination, 'Activate').waitFor()
    await capture(p, 'payment-inactive')
    checks.push('Created and deactivated a new payment destination with a generated demo QR')
    await visit(p, '/admin/catalog')
    const category = p
        .locator('details')
        .filter({ has: p.locator('summary').filter({ hasText: /^Category$/ }) })
        .last()
    await category.locator('summary').click()
    const choices = field(category, 'choices')
    await choices.fill((await choices.inputValue()) + '\nAccessories')
    await capture(p, 'catalog-choices')
    await button(category, 'Save choices').click()
    await p
        .getByText(/Catalogue choices updated/)
        .first()
        .waitFor()
    await visit(p, '/admin/catalog?new=1')
    await field(p, 'category').selectOption('Accessories')
    await p.getByText('2 · Specifications').first().waitFor()
    await capture(p, 'catalog-accessory')
    checks.push('Managed accessory category and opened its measurement-free editor')
}

async function actions() {
    const order = async (role, n) => {
        const p = await session(role)
        await visit(p, (role === 'customer' ? '' : '/admin') + '/orders?q=LU-TEST-' + n)
        return p
    }
    const receipt = (valid) => ({
        name: 'synthetic.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n% Example transfer\n' + (valid ? '%%EOF' : 'invalid')),
    })
    const act = async (p, name, id, fields = {}) => {
        await button(p, name).click()
        const m = modal(p)
        await m.waitFor()
        for (const [fieldName, value] of Object.entries(fields)) {
            const target = field(m, fieldName)
            if (value === true) await target.check()
            else if (fieldName === 'evidence' || fieldName === 'prescription')
                await target.setInputFiles(value)
            else if (fieldName === 'rx_status') await target.selectOption(value)
            else await target.fill(value)
        }
        await capture(p, id, profiles, false)
        await button(m, name).click()
        await m.waitFor({ state: 'hidden' })
        checks.push(name)
    }
    const customer = await order('customer', 6)
    await button(customer, 'Submit payment proof').click()
    const proof = modal(customer)
    await field(proof, 'reference').fill('DEMO-UPLOAD')
    await field(proof, 'payment_date').fill(new Date().toISOString().slice(0, 10))
    await field(proof, 'evidence').setInputFiles(receipt(false))
    await capture(customer, 'proof-upload', profiles, false)
    await button(proof, 'Submit payment proof').click()
    await proof.locator('[role="alert"]').first().waitFor()
    assert.equal(await field(proof, 'reference').inputValue(), 'DEMO-UPLOAD')
    await capture(customer, 'proof-error', profiles, false)
    await field(proof, 'evidence').setInputFiles(receipt(true))
    await button(proof, 'Submit payment proof').click()
    await proof.waitFor({ state: 'hidden' })
    await customer.getByText('Proof submitted', { exact: true }).first().waitFor()
    checks.push('Invalid payment evidence retained reference and valid replacement succeeded')
    const cashier = await order('cashier', 2)
    await act(cashier, 'Start payment review', 'review-proof')
    await dialog(cashier, 'Reject proof', 'reject-proof')
    await act(cashier, 'Verify transfer', 'verify-proof', {
        reference: 'DEMO2',
        account: '00001234',
        amount: '3950',
        payment_date: data.today,
        matched: true,
    })
    const optician = await order('optician', 2)
    await act(optician, 'Start preparation', 'prepare')
    await act(optician, 'Mark ready', 'mark-ready', { checked: true })
    const handover = await order('cashier', 2)
    await dialog(handover, 'Record handover', 'handover')
    await order('optician', 3)
    await act(optician, 'Review optical requirements', 'optical-review', {
        rx_status: 'correction',
        notes: 'Please provide a legible copy.',
    })
    await order('customer', 3)
    await dialog(customer, 'Upload correction', 'optical-correction')
    const sales = await order('sales', 5)
    await dialog(sales, 'Accept order', 'order-accept')
    await dialog(sales, 'Reject order', 'order-reject')
    await dialog(sales, 'Send revised quote', 'order-quote')
    await order('customer', 1)
    await act(customer, 'Request refund', 'refund-request', { amount: '10', reason: 'Partial adjustment' })
    const owner = await order('owner', 1)
    await dialog(owner, 'Inspect return', 'return')
    await dialog(owner, 'Reject refund', 'refund-reject')
    await act(owner, 'Approve refund', 'refund-approve', { reason: 'Within agreed terms' })
    await act(owner, 'Record repayment', 'refund-send', { reference: 'REFUND-001', evidence: receipt(true) })
    await act(owner, 'Verify repayment', 'refund-verify', {
        reference: 'REFUND-001',
        amount: '10',
        matched: true,
    })
    await capture(owner, 'refunded')
    await order('customer', 7)
    await act(customer, 'Request cancellation', 'cancel-request', { reason: 'Change of plan' })
    await order('owner', 7)
    await dialog(owner, 'Decline cancellation', 'cancel-deny')
    await act(owner, 'Approve cancellation', 'cancel-approve', { reason: 'Within agreed terms' })
    await dialog(owner, 'Record document correction', 'addendum')
}

async function media() {
    const p = await session('owner')
    await visit(p, '/frames/1')
    const buffer = await p.locator('.product-stage').first().screenshot()
    await visit(p, '/admin/catalog?edit=1')
    const gallery = p
        .locator('form')
        .filter({ has: p.getByText('Save gallery', { exact: true }) })
        .first()
    await gallery
        .locator('input[type=file][multiple]')
        .setInputFiles([{ name: 'demo-frame.png', mimeType: 'image/png', buffer }])
    await gallery.getByLabel('Alternative text').fill('Tana green eyeglasses, front view')
    await gallery.getByRole('radio').first().check()
    await capture(p, 'gallery-upload')
    await button(gallery, 'Save gallery').click()
    await p.getByText('Gallery saved.', { exact: true }).first().waitFor()
    await visit(p, '/frames/1')
    await dialog(p, 'Enlarge photo', 'gallery-full')
    await p.route('**/catalog-media/**', (route) => route.abort())
    await visit(p, '/frames/1')
    const retry = button(p, /Unable to load this view/)
    await retry.waitFor()
    await capture(p, 'gallery-missing')
    await p.unroute('**/catalog-media/**')
    await retry.click()
    await button(p, 'Enlarge photo').waitFor()
    checks.push('Local synthetic gallery upload, fallback and recovery')
}
async function setup() {
    await screen('guest', 'setup-closed', '/', profiles, 503)
    const p = await session('owner')
    await visit(p, '/admin/settings')
    for (let i = 1; i <= 7; i++) {
        await p
            .getByText(new RegExp('Step ' + i + ' of 7'))
            .first()
            .waitFor()
        await p.evaluate(() => window.scrollTo(0, 0))
        await capture(p, 'setup-' + i, profiles, false)
        if (i === 7) p.once('dialog', (d) => d.accept())
        await button(p, i === 7 ? 'Finish setup' : 'Continue').click()
    }
    await p.getByText('Setup complete.', { exact: true }).first().waitFor()
    checks.push('Private setup completed on a new isolated fixture')
}

async function focusEstimate(p) {
    await p.evaluate(() => {
        const previous = document.activeElement
        const x = scrollX,
            y = scrollY
        window.focusSample = new Promise((resolve) =>
            window.addEventListener(
                'keydown',
                (event) => {
                    requestAnimationFrame(() =>
                        requestAnimationFrame(() => {
                            const current = document.activeElement
                            resolve(
                                current !== previous &&
                                    current !== document.body &&
                                    current?.matches(':focus-visible')
                                    ? Math.round(performance.now() - event.timeStamp)
                                    : null,
                            )
                            if (previous instanceof HTMLElement && previous !== document.body)
                                previous.focus({ preventScroll: true })
                            else current?.blur()
                            window.scrollTo({ left: x, top: y, behavior: 'instant' })
                        }),
                    )
                },
                { once: true, capture: true },
            ),
        )
    })
    await p.keyboard.press('Tab')
    return p.evaluate(() => window.focusSample)
}

async function main() {
    await mkdir(output, { recursive: true })
    if (phase === 'before') return primary()
    if (phase === 'large') {
        const { workspace } = await import('./glass-workspace.mjs')
        return workspace({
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
        })
    }
    const groups = {
        setup,
        primary,
        storefront,
        identity,
        checkout,
        staff,
        drawer,
        settings,
        actions,
        media,
        extras,
    }
    const requested = process.env.COVERAGE_GROUP?.split(',') || Object.keys(groups)
    if (process.env.COVERAGE_GROUP) {
        groups.quick = async () => {
            const p = await session('guest')
            await resize(p, 390)
            await visit(p, '/')
            await dialog(p, 'Quick view Tana', 'quick-view', [390, 768, 1440])
        }
        groups.print = async () => {
            await screen('customer', 'receipt', '/orders/1/receipts/' + data.receipt)
            await screen('customer', 'invoice', '/orders/1/invoice')
        }
    }
    if (process.env.COVERAGE_GROUP && !smoke) {
        const prior = JSON.parse(await readFile(output + 'coverage.json', 'utf8'))
        assert.deepEqual(routes, prior.routes)
        rows.push(...prior.rows)
        for (const hash of prior.builds ?? [prior.manifest]) if (!builds.includes(hash)) builds.push(hash)
        checks.push(...prior.checks)
        failures.push(...prior.failures.filter(([group]) => !requested.includes(group)))
    }
    for (const group of requested) {
        try {
            await groups[group]()
        } catch (error) {
            console.error('Failed', group, error.message.slice(0, 300))
            failures.push([group, error.message.split('\n')[0]])
            if (group === 'setup') break
        }
    }
}

async function index() {
    const text = [
        '# Browser coverage · ' + phase,
        '',
        'Each link opens a local image at the indicated CSS width. Dialogs use a viewport capture. The remaining pages include scrolling content except for onboarding, which focuses on the selected step.',
        '',
        'Keyboard estimates show the delay from a trusted Tab keydown to the second animation callback after focus visibly changed. A dash indicates no qualifying sample. These are single observations, not presentation times or percentiles. The JSON includes route methods, middleware, checks and layout measurements.',
        '',
        '| State | Role | Phone | Tablet | Desktop | Tab estimate at 390 / 768 / 1440 px (ms) |',
        '| --- | --- | --- | --- | --- | --- |',
    ]
    for (const id of [...new Set(rows.map((r) => r.id))].sort()) {
        const group = rows.filter((r) => r.id === id)
        const link = (lo, hi) =>
            group
                .filter((r) => r.width >= lo && r.width < hi)
                .map((r) => '[' + r.width + '](' + r.image + ')')
                .join(' · ') || '—'
        const estimate = [390, 768, 1440]
            .map((w) => group.find((r) => r.width === w)?.focus ?? '—')
            .join(' / ')
        text.push(
            '| ' +
                [
                    id.replaceAll('-', ' '),
                    group[0].role,
                    link(0, 600),
                    link(600, 1100),
                    link(1100, Infinity),
                    estimate,
                ].join(' | ') +
                ' |',
        )
    }
    text.push('', '[Machine-readable evidence](coverage.json)', '')
    await writeFile(output + 'index.md', text.join('\n'))
}

try {
    await main()
    assert.deepEqual(failures, [])
    if (phase !== 'before')
        assert.deepEqual(
            rows.filter((r) => r.overflow || r.broken).map((r) => r.image),
            [],
        )
} finally {
    await persist()
    await index()
    await browser.close()
}
