import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'

const baseURL = process.env.SHOP_URL
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) && process.env.SHOP_FIXTURE === 'glass_e2e')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
const errors = []
const page = await browser.newPage({
    baseURL,
    viewport: { width: 1440, height: 1800 },
    hasTouch: true,
    reducedMotion: 'reduce',
})
page.setDefaultTimeout(10000)
page.on('pageerror', (e) => errors.push(String(e)))
page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
const card = page.getByRole('article', { name: 'Orbit 01', exact: true })
const button = (root, name) => root.getByRole('button', { name, exact: true })
const screenshot = async (name, locator) => {
    if (process.env.SCREEN_DIR) {
        await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
        await locator.screenshot({
            style: '.site-header{visibility:hidden!important}',
            path: process.env.SCREEN_DIR + '/release-' + name + '.png',
        })
    }
}
const fits = async () =>
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
try {
    async function checkWidths(paths) {
        for (const path of paths) {
            const response = await page.goto(path)
            assert.equal(response.status(), 200, path)
            await page.locator('main').first().waitFor()
            await page.evaluate(() => document.fonts.ready)
            for (const width of [1440, 820, 390]) {
                await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
                await page.evaluate(
                    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
                )
                assert(
                    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                    path + ' at ' + width,
                )
            }
        }
    }
    await checkWidths([
        '/login',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/staff/login',
        '/staff/activate',
    ])
    await page.setViewportSize({ width: 1440, height: 1800 })
    await page.goto('/')
    await card.waitFor()
    assert.equal(await page.locator('footer a[href="/staff/login"]').count(), 0)
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await card.locator('.card-dots').count(), 0)
    assert.equal(await button(card, '51').getAttribute('aria-pressed'), 'true')
    assert(await button(page.getByRole('article', { name: 'Sold out sample' }), '47').isDisabled())
    assert(await button(page.getByRole('article', { name: 'Sold out sample' }), 'Sold out').isDisabled())
    const studio = card.locator('.card-studio')
    const style = await page.addStyleTag({
        content: '.editorial-grid{grid-template-columns:1122px!important}',
    })
    await screenshot('orbit-1122', studio)
    await style.evaluate((el) => el.remove())
    for (const width of [1440, 820, 390, 320]) {
        await page.setViewportSize({ width, height: width < 400 ? 844 : 1000 })
        await button(card, 'Size guide').evaluate((e) => e.blur())
        await screenshot('orbit-' + width, studio)
        await fits()
        await button(card, 'Size guide').focus()
        await page.keyboard.press('Enter')
        const modal = page.getByRole('dialog', { name: 'Size guide' })
        await modal.waitFor()
        assert.match(await modal.innerText(), /51 mm/)
        assert(await modal.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
        await page.keyboard.press('Escape')
        await modal.waitFor({ state: 'hidden' })
        assert(await button(card, 'Size guide').evaluate((e) => e === document.activeElement))
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await card.evaluate((node) => {
        node.querySelector('.card-brand span').lastChild.textContent =
            'A long independent optical business name'
        node.querySelector('h3 a').textContent = 'Extended collection name for narrow screen and zoom checks'
    })
    await fits()
    assert(await studio.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await page.reload()
    await button(card, '49').tap()
    await card.getByText('4,250 ETB').waitFor()
    const dots = card.locator('.card-dots button')
    assert.equal(await dots.count(), 3)
    await dots.first().focus()
    await page.keyboard.press('ArrowRight')
    await card.getByRole('img', { name: 'Fixture side' }).waitFor()
    await dots.nth(2).click()
    await card.getByRole('img', { name: 'Fixture detail' }).waitFor()
    const photo = card.locator('.card-photo')
    await photo.dispatchEvent('touchstart', { touches: [{ identifier: 1, clientX: 220, clientY: 140 }] })
    await photo.dispatchEvent('touchend', { changedTouches: [{ identifier: 1, clientX: 65, clientY: 140 }] })
    await card.locator('img[alt="Fixture front"]').waitFor()
    await photo.locator('img').dispatchEvent('error')
    await button(card, 'Photo unavailable · Retry').click()
    await card.locator('img[alt="Fixture front"]').waitFor()
    await card.locator('.save-frame').click()
    await card.locator('.save-frame[aria-pressed=true]').waitFor()
    await button(card, 'Add to bag').click()
    const drawer = page.locator('.drawer-backdrop[open]')
    await drawer.waitFor()
    assert.match(await drawer.innerText(), /49–19–140/)
    const requested = await drawer
        .locator('option')
        .filter({ hasText: /TEST-ORBIT-51/ })
        .getAttribute('value')
    assert(requested)
    await drawer.locator('select').selectOption(requested)
    await drawer
        .locator('.bag-desc p')
        .filter({ hasText: /51–19–140/ })
        .first()
        .waitFor()
    await page.goto('/saved')
    await card.waitFor()
    await page.goto('/register')
    const password = randomUUID()
    await page.fill('#name', 'Test Shopper')
    const email = randomUUID() + '@example.test'
    await page.fill('#email', email)
    await page.fill('#password', password)
    await page.fill('#password_confirmation', password)
    await page.locator('.auth-card button[type=submit]').click()
    await page.waitForURL(baseURL + '/')
    await checkWidths(['/saved', '/bag', '/orders', '/notifications', '/account'])
    const mail = process.env.MAILPIT_URL
    if (mail) {
        assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(mail))
        await button(page, 'Email me a code').click()
        let code
        for (let i = 0; i < 30 && !code; i++) {
            const inbox = await (await fetch(mail + '/api/v1/messages')).json()
            const message = inbox.messages.find(
                (m) => m.To?.[0]?.Address === email && m.Subject.includes('Verify your email'),
            )
            if (message) {
                const body = await (await fetch(mail + '/api/v1/message/' + message.ID)).json()
                code = body.HTML.match(/Your verification code is ([0-9]{8})/)?.[1]
            }
            if (!code) await pause(500)
        }
        assert(code, 'Verification email was not delivered to the isolated inbox')
        await page.getByLabel('Verification code', { exact: true }).fill(code)
        await button(page, 'Verify email').click()
        await page.getByText('Your sign-in email is verified.').waitFor()
        console.log('Guest and customer pages at three widths and Mailpit email verification passed')
    }
    await page.goto('/saved')
    await card.waitFor()
    await card.locator('.save-frame').click()
    await card.waitFor({ state: 'hidden' })
    await page.goto('/bag')
    await page
        .locator('.bag-desc p')
        .filter({ hasText: /51–19–140/ })
        .first()
        .waitFor()
    await fits()
    assert.deepEqual(errors, [])
    console.log(
        'Reference scale, grid, touch, keyboard, fallback, sold-out, guest favorites, registration and real bag variant changes passed',
    )
} finally {
    await browser.close()
}
