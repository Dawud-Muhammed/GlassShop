// This changes demo storefront settings and writes a synthetic orderable product.
// Run only against the same disposable browser fixture used by checkouts.mjs.
import { chromium } from 'playwright-core'
import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { strict as assert } from 'node:assert'
const app = process.env.SHOP_URL
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(app) && process.env.SHOP_FIXTURE === 'glass_e2e')
assert(process.env.SHOP_OWNER_PASSWORD)
global.FileReader = class {
    readAsArrayBuffer(blob) {
        blob.arrayBuffer().then((data) => {
            this.result = data
            this.onloadend()
        })
    }
}
const group = new THREE.Group()
const material = new THREE.MeshStandardMaterial({ color: 0x0e458c })
for (const x of [-1.2, 1.2]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 12, 48), material)
    rim.position.x = x
    group.add(rim)
}
group.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.13, 0.12), material))
const mesh = Buffer.from(await new GLTFExporter().parseAsync(group, { binary: true }))
const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
)

const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME,
    args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 1320, height: 860 } })
page.setDefaultTimeout(6500)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

page.on('response', (r) => {
    if (r.status() >= 500) errors.push(r.url())
})
async function screen(name) {
    if (process.env.SCREEN_DIR)
        await page.screenshot({ path: process.env.SCREEN_DIR + '/catalog-' + name + '.png' })
}
async function submit(name) {
    await page.getByRole('button', { name, exact: true }).click()
}
async function field(name, value, index = 0) {
    return page
        .locator('form [name="' + name + '"]')
        .nth(index)
        .fill(value)
}
try {
    await page.goto(app + '/staff/login')
    await field('email', process.env.SHOP_OWNER_EMAIL || 'owner@example.test')
    await field('password', process.env.SHOP_OWNER_PASSWORD)
    await page.locator('.auth-content form button[type=submit]').click()
    await page.waitForURL(app + '/admin')
    await page.goto(app + '/admin/catalog')
    const slug = 'test-' + Date.now()
    await page.getByRole('link', { name: 'Add product' }).click()
    await field('name', slug)
    await field('description', 'Curved midnight rims.')
    for (const [key, value] of Object.entries({
        category: 'Eyeglasses',
        silhouette: 'round',
        material: 'Acetate',
    }))
        await page.locator('form [name="' + key + '"]').selectOption(value)
    for (let i = 0; i < 2; i++) {
        if (i === 1) await submit('Add variant')
        for (const [key, value] of Object.entries({
            sku: slug + '-' + i,
            finish: i ? 'Oak' : 'Midnight',
            lens_width: '51',
            bridge_width: '18',
            temple_length: '138',
            selling_price: '2000.15',
            discount_price: '1650.25',
            cost: '1000',
        }))
            await field('variants[' + i + '][' + key + ']', value)
    }
    await screen('editor')
    await submit('Save draft')
    await page.waitForURL(/edit=/)
    console.log('Draft created', page.url())
    const editUrl = page.url()
    await page
        .locator('input[type=file][multiple]')
        .first()
        .setInputFiles([
            { name: 'tiny.png', mimeType: 'image/png', buffer: png },
            { name: 'test.glb', mimeType: 'model/gltf-binary', buffer: mesh },
        ])
    await page.getByLabel('Alternative text').nth(0).fill('Midnight frame')
    await page.getByLabel('Alternative text').nth(1).fill('3D frame model')
    await page.getByRole('radio').first().check()
    await page.locator('.catalog-model canvas').waitFor({ state: 'visible' })
    console.log('Local GLB OK')
    await page.getByRole('button', { name: 'Save gallery' }).first().click()
    await page.getByText('Gallery saved.').waitFor()
    await page
        .getByRole('link', { name: /Preview TEST-/ })
        .first()
        .click()
    await page.locator('.catalog-photo').waitFor()
    await submit('3D')
    const canvas = page.locator('.catalog-model canvas')
    await canvas.waitFor({ state: 'visible' })
    await canvas.focus()
    await canvas.press('ArrowRight')
    await canvas.press('Home')
    await screen('preview')
    console.log('Preview GLB OK')
    await page.goto(editUrl)
    await submit('Publish saved draft')
    await page.getByText('PUBLISHED', { exact: true }).waitFor()
    await page.goto(app + '/admin/settings')
    await page
        .locator('select[name=featured_model]')
        .selectOption({ label: slug + ' · ' + slug.toUpperCase() + '-0' })
    await field('promotion', 'Find your next look')
    await submit('Save storefront')
    await page.getByText('Storefront updated.').waitFor()
    await page.goto(app + '/')
    await page.getByText('Find your next look').waitFor()
    await page.locator('.model-feature canvas').waitFor({ state: 'visible' })
    console.log('Spotlight OK')
    await page.goto(app + '/products/' + slug)
    await page.getByText('1,650.25 ETB').first().waitFor()
    await page.getByText(/Oak · 51/).click()
    await page.waitForURL(/sku=/)
    console.log('Variant navigation OK')
    await page.setViewportSize({ width: 390, height: 844 })
    for (const url of ['/products/' + slug, '/admin/settings', editUrl]) {
        await page.goto(new URL(url, app).href)
        await page.waitForSelector('h1')
        const dims = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])
        console.log(url, dims)
        assert.equal(dims[0], dims[1])
    }
    await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
            return type === 'webgl2' ? null : original.call(this, type, ...args)
        }
    })
    await page.goto(app + '/products/' + slug)
    await submit('3D')
    await page.getByText('3D view unavailable').waitFor()
    await page.locator('.catalog-model img').evaluate((img) => img.decode())
    assert.ok(
        await page.locator('.catalog-model img').evaluate((img) => img.complete && img.naturalWidth > 0),
    )
    console.log('No WebGL fallback OK')
    await page.goto(editUrl)
    await field('name', 'Model renamed')
    await submit('Save product')
    await page.getByRole('heading', { name: 'Model renamed' }).waitFor()
    page.once('dialog', (dialog) => dialog.accept())
    await submit('Archive')
    await page.getByRole('button', { name: 'Return to draft' }).waitFor()
    const result = await page.goto(app + '/products/' + slug)
    assert.equal(result.status(), 404)
    assert.deepEqual(errors, [])
    console.log('Edit + archive OK')
} catch (e) {
    await screen('failure')
    throw e
} finally {
    await browser.close()
}
