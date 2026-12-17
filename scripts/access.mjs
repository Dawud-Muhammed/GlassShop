// Local browser fixture only. Requires the queue worker and Mailpit running for this fixture.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'

const baseURL = process.env.SHOP_URL
const mailURL = process.env.MAILPIT_URL || 'http://127.0.0.1:8025'
const ownerEmail = process.env.SHOP_OWNER_EMAIL || 'owner@example.test'
const ownerPassword = process.env.SHOP_OWNER_PASSWORD
for (const url of [baseURL, mailURL]) assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(url))
assert(process.env.SHOP_FIXTURE === 'glass_e2e' && ownerPassword)
const id = randomUUID().slice(0, 8)
const email = 'desk-' + id + '@example.test'
const staffName = 'Branch tester ' + id
const location = 'Addis ' + id
const btn = (page, name) => page.getByRole('button', { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })

async function accountLink(path) {
    for (let i = 0; i < 30; i++) {
        const index = await (await fetch(mailURL + '/api/v1/messages')).json()
        const mail = index.messages.find((m) => m.To?.[0]?.Address === email)
        if (mail) {
            const contents = await (await fetch(mailURL + '/api/v1/message/' + mail.ID)).json()
            const url = contents.HTML.match(/href="([^"]+#[a-f0-9]{64})"/)?.[1]
            if (url?.startsWith(baseURL + path + '#')) {
                assert(contents.HTML.includes(path === '/staff/activate' ? '24 hours' : 'one hour'))
                assert(contents.HTML.includes(mail.From.Name))
                return url
            }
        }
        await pause(500)
    }
    throw new Error('No matching account email. Check Mailpit, the queue worker and APP_URL.')
}

async function enterPassword(page, password) {
    await field(page, 'Email address').fill(email)
    await field(page, 'New password').fill(password)
    await field(page, 'Confirm password').fill(password)
}

const browser = await chromium.launch({ executablePath: process.env.CHROME })
const errors = []
async function client(width, height) {
    const page = await browser.newPage({ baseURL, viewport: { width, height } })
    page.setDefaultTimeout(7000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
        if (r.status() >= 500) errors.push(r.url().split('#')[0])
    })
    page.on('dialog', (d) => d.accept())
    return page
}

try {
    const owner = await client(1440, 900)
    await owner.goto('/staff/login')
    await field(owner, 'Email address').fill(ownerEmail)
    await owner.locator('#password').fill(ownerPassword)
    await btn(owner, 'Staff sign-in').click()
    await owner.waitForURL('**/admin')
    await owner.getByRole('link', { name: 'Team & branches' }).click()
    await btn(owner, 'Branches').click()
    const branch = owner.locator('form').filter({ has: owner.getByText('New branch') })
    await field(branch, 'Name').fill(location)
    await field(branch, 'Code').fill('AB' + id)
    await btn(branch, 'Create branch').click()
    await owner.getByText('Branch saved.').waitFor()

    await btn(owner, 'Team').click()
    await owner.getByText('Invite a staff member').click()
    const form = owner.locator('form').filter({ has: btn(owner, 'Send invitation') })
    await field(form, 'Full name').fill(staffName)
    await field(form, 'Email address').fill(email)
    await field(form, 'Phone').fill('0900000000')
    await form
        .getByRole('group', { name: /active branch/ })
        .getByLabel('Branch Manager')
        .check()
    await form.getByRole('group', { name: location }).getByLabel('Cashier').check()
    assert.equal(await form.getByText('Resulting access').count(), 2)
    if (process.env.SCREEN_DIR) await owner.screenshot({ path: process.env.SCREEN_DIR + '/staff-invite.png' })
    await btn(form, 'Send invitation').click()
    await owner.getByText(email, { exact: true }).waitFor()
    console.log('Owner created a branch, reviewed effective permissions and invited a staff member')

    const staff = await client(390, 844)
    await staff.goto(await accountLink('/staff/activate'))
    await enterPassword(staff, randomUUID())
    await btn(staff, 'Activate account').click()
    await staff.waitForURL('**/admin')
    console.log('Account activated from Mailpit')

    const menu = btn(staff, 'Open shop desk navigation')
    await menu.click()
    await staff.getByRole('link', { name: 'Team & branches' }).click()
    await staff.waitForURL('**/admin/access')
    await staff.getByText(staffName + ' · Branch Manager').click()
    assert.equal(await staff.locator('details[open]').getByRole('button').count(), 0)
    assert.equal(await staff.getByText(ownerEmail).count(), 0)
    if (process.env.SCREEN_DIR) await staff.screenshot({ path: process.env.SCREEN_DIR + '/staff-mobile.png' })
    assert(await staff.evaluate(() => document.body.scrollWidth <= window.innerWidth))
    await btn(staff, 'Roles').click()
    assert.equal(
        await staff
            .locator('section')
            .filter({ has: staff.getByRole('heading', { name: 'Branch Manager' }) })
            .getByText('Edit', { exact: true })
            .count(),
        0,
    )
    const selector = field(staff, 'Working branch')
    assert.equal(await selector.getByRole('option').count(), 2)
    await selector.selectOption({ label: location })
    await staff.waitForURL('**/admin')
    await staff.getByRole('heading').first().waitFor()
    await menu.click()
    for (const label of ['Team & branches', 'Payment methods', 'Catalogue', 'Reports', 'Settings', 'Stock'])
        assert.equal(await staff.getByRole('link', { name: label, exact: true }).count(), 0)
    assert.equal(await staff.getByRole('link', { name: 'Orders', exact: true }).count(), 1)
    assert(await staff.evaluate(() => document.body.scrollWidth <= window.innerWidth))
    await staff.keyboard.press('Escape')
    assert(await menu.evaluate((el) => el === document.activeElement))
    console.log('Manager self-edit blocked, branch switching, cashier visibility and mobile width passed')

    const reset = await client(390, 844)
    await reset.goto('/forgot-password')
    await field(reset, 'Email address').fill(email)
    await btn(reset, 'Send reset link').click()
    await reset.goto(await accountLink('/reset-password'))
    const password = randomUUID()
    await enterPassword(reset, password)
    await btn(reset, 'Change password').click()
    await reset.waitForURL('**/staff/login')
    await staff.goto('/admin')
    await staff.waitForURL('**/staff/login')
    await field(staff, 'Email address').fill(email)
    await staff.locator('#password').fill(password)
    await btn(staff, 'Staff sign-in').click()
    await staff.waitForURL('**/admin')
    console.log('Password reset from Mailpit and session revocation passed')

    await owner.reload()
    const person = owner.locator('details').filter({ hasText: staffName }).last()
    await person.locator('summary').click()
    await btn(person, 'Suspend account').click()
    await owner.getByText(staffName + ' · Suspended').waitFor()
    await staff.goto('/admin')
    await staff.waitForURL('**/staff/login')
    assert.deepEqual(errors, [])
    console.log('Suspension ended staff access')
} finally {
    await browser.close()
}
