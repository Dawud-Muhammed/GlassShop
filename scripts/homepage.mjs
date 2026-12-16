import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const label = process.argv[2] || 'after'
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] })
const data = {}
const errors = []
const url = process.env.SHOP_URL || 'http://127.0.0.1:8000'
for (const [width, height] of [
    [1440, 900],
    [820, 1180],
    [390, 844],
]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url)
    await page.waitForSelector('#fit', { timeout: 5000 })
    await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
            [...document.images].filter((i) => i.loading !== 'lazy').map((i) => i.decode().catch(() => {})),
        )
    })
    data[width] = await page.evaluate(() => {
        const size = (s) => {
            const r = document.querySelector(s).getBoundingClientRect()
            return [r.width, r.height]
        }
        return {
            model: size('.campaign__model:not(.campaign__shoulder)'),
            ring: size('.campaign__ring'),
            font: parseFloat(getComputedStyle(document.querySelector('.campaign h1')).fontSize),
            button: size('.campaign__cta'),
            fit: document.querySelector('#fit h2').innerText,
            assembly: /explore.*assembly/i.test(document.body.innerText),
            gap:
                document.querySelector('.site-footer').getBoundingClientRect().top -
                document.querySelector('#fit').getBoundingClientRect().bottom,
            overflow: document.documentElement.scrollWidth - innerWidth,
        }
    })
    await page.screenshot({ path: 'docs/screenshots/' + label + '-' + width + '.png' })
    await page.locator('#fit').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'docs/screenshots/' + label + '-fit-' + width + '.png' })
    await page.close()
}
console.log(data)
writeFileSync('docs/screenshots/' + label + '.json', JSON.stringify(data, null, 2))
if (label === 'after') {
    const baseline = JSON.parse(readFileSync('docs/screenshots/before.json'))
    for (const [width, row] of Object.entries(data)) {
        const original = baseline[width]
        for (const item of ['model', 'ring', 'font']) {
            const before = [original[item]].flat(),
                after = [row[item]].flat()
            after.forEach((value, i) =>
                assert(Math.abs(value / before[i] - 0.75) < 0.001, width + ' ' + item),
            )
        }
        assert.deepEqual(row.button, original.button)
        assert.equal(row.assembly, false)
        assert.equal(row.gap, 0)
        assert.equal(row.overflow, 0)
        assert.equal(row.fit, original.fit)
    }
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url + '/?hero-debug=1#construction')
    await page.waitForSelector('.campaign__model')
    await page.mouse.move(400, 520)
    await page.waitForFunction(
        () => getComputedStyle(document.querySelector('.campaign__model')).transform !== 'none',
        {},
        { timeout: 5000 },
    )
    assert.equal(await page.locator('.pin-spacer,#construction,#after-assembly').count(), 0)
    await page.keyboard.press('Tab')
    await page.locator('.campaign__cta').focus()
    await page.keyboard.press('Enter')
    await page.waitForURL('**#collection')
    await page.locator('#frame-search').fill('Tana')
    assert.equal(await page.locator('.tile').count(), 1)
    await page.waitForTimeout(350)
    assert.deepEqual(errors, [])
    console.log('Measurements, fit guide, keyboard, live motion and search passed')
}
await browser.close()
