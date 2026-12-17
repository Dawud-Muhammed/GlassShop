import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const label = process.argv[2] || 'after'
const verify = label === 'after' || label === 'showroom'
const url = process.env.SHOP_URL || 'http://127.0.0.1:8000'
const shots = 'docs/screenshots/'
const baseline = (name) => JSON.parse(readFileSync(shots + name + '.json', 'utf8'))
const before = verify && baseline('before')
const releaseBefore = verify && baseline('release-before')
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] })
const data = {}
const errors = []

// Change only this browser's initial Inertia props. The shop and its published images stay untouched.
function substitutePortrait() {
    const observer = new MutationObserver(() => {
        const root = document.querySelector('#app')
        if (!root) return
        observer.disconnect()
        const script = document.querySelector('script[data-page="app"]')
        const page = JSON.parse(script ? script.textContent : root.dataset.page)
        page.props.shop.heroUrl = '/hero/model.webp'
        page.props.shop.hero = ['See the world', 'in frames that', 'feel like you']
        if (script) script.textContent = JSON.stringify(page)
        else root.dataset.page = JSON.stringify(page)
    })
    observer.observe(document, { childList: true, subtree: true })
}

async function openPage(viewport, { portrait = false, motion = false } = {}) {
    const page = await browser.newPage({ viewport, reducedMotion: motion ? 'no-preference' : 'reduce' })
    page.on('pageerror', (error) => errors.push(error.message))
    if (portrait) await page.addInitScript(substitutePortrait)
    await page.goto(motion ? new URL('/?hero-debug=1#construction', url).href : url)
    await page.waitForSelector('.nav-actions', { timeout: 10000 })
    await page.waitForSelector('#collection', { timeout: 10000 })
    await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all([...document.querySelectorAll('.campaign img')].map((image) => image.decode()))
    })
    return page
}

async function measure(page) {
    return page.evaluate(() => {
        const rect = (s) => document.querySelector(s).getBoundingClientRect()
        const size = (s) => [rect(s).width, rect(s).height]
        const edges = (s) => [rect(s).left, rect(s).right]
        const scene = document.querySelector('.campaign__scene')
        const bounds = rect('.campaign')
        const copy = rect('.campaign__copy')
        return {
            hero: size('.campaign'),
            header: edges('.site-header'),
            ...(scene
                ? {
                      image: new URL(scene.currentSrc).pathname,
                      natural: [scene.naturalWidth, scene.naturalHeight],
                      scene: size('.campaign__scene'),
                      sceneOffset: [
                          rect('.campaign__scene').left - bounds.left,
                          rect('.campaign__scene').top - bounds.top,
                      ],
                      campaign: edges('.campaign'),
                      collection: edges('#collection'),
                      footer: edges('.site-footer'),
                      cap: parseFloat(
                          getComputedStyle(document.querySelector('#collection')).getPropertyValue(
                              '--container-max',
                          ),
                      ),
                      copyFits:
                          copy.left >= bounds.left &&
                          copy.top >= bounds.top &&
                          copy.bottom <= bounds.bottom &&
                          copy.right <= bounds.right,
                  }
                : {
                      model: size('.campaign__model:not(.campaign__shoulder)'),
                      ring: size('.campaign__ring'),
                  }),
            lines: [...document.querySelectorAll('.campaign h1 > span')].map((line) => line.innerText.trim()),
            font: parseFloat(getComputedStyle(document.querySelector('.campaign h1')).fontSize),
            button: size('.campaign__cta'),
            fitElements: document.querySelectorAll('#fit, a[href$="#fit"]').length,
            assembly: /explore.*assembly/i.test(document.body.innerText),
            overflow: document.documentElement.scrollWidth - innerWidth,
        }
    })
}

function checkLayout(row) {
    assert.equal(row.assembly, false)
    assert.equal(row.fitElements, 0)
    assert.equal(row.overflow, 0)
}

async function checkShowroom(page, row, { width, height }) {
    const mobile = width < 520 || width / height <= 11 / 20
    const expected = mobile ? '/hero/showroom-mobile.webp' : '/hero/showroom.webp'
    checkLayout(row)
    assert.equal(row.image, expected)
    for (const area of ['header', 'campaign', 'footer']) {
        row[area].forEach((edge, i) =>
            assert(Math.abs(edge - row.collection[i]) <= 1, width + ' ' + area + ' alignment'),
        )
    }
    const [w, h] = row.scene
    const [naturalWidth, naturalHeight] = row.natural
    assert(w > 0 && h > 0)
    assert(Math.abs(h - (w * naturalHeight) / naturalWidth) <= 1, width + ' photograph aspect ratio')
    row.scene.forEach((side, i) => {
        assert(Math.abs(row.sceneOffset[i]) <= 1, width + ' photograph offset')
        assert(Math.abs(side - row.hero[i]) <= 1, width + ' photograph bounds')
    })
    assert.equal(row.copyFits, true)
    assert.deepEqual(row.lines, ['Frames for', 'every mood.'])
    assert(row.button[0] >= 44 && row.button[1] >= 44)
    assert.equal(await page.locator('.campaign img').count(), 1)
    const images = await page.evaluate(() =>
        performance
            .getEntriesByType('resource')
            .map(({ name }) => new URL(name).pathname)
            .filter((path) => /^\/hero\/(showroom(-mobile)?|model|glass-ring)\.webp$/.test(path)),
    )
    assert.deepEqual([...new Set(images)], [expected], 'Load only the matching showroom composition')
}

function checkPortrait(row, width) {
    checkLayout(row)
    assert.equal(row.hero[0], width)
    assert.deepEqual(row.header, [0, width])
    assert.deepEqual(row.lines, ['See the world', 'in frames that', 'feel like you.'])
    // The wider viewport has no historical measurements for the portrait layers.
    if (width === 2090) return
    const original = before[width]
    for (const item of ['model', 'ring', 'font']) {
        const previous = [original[item]].flat()
        const current = [row[item]].flat()
        current.forEach((value, i) =>
            assert(Math.abs(value / previous[i] - 0.75) < 0.001, width + ' ' + item),
        )
    }
    // Chromium headless shell and full Chrome have two recorded font metrics.
    const [w, h] = row.button
    assert.equal(h, original.button[1])
    assert([original.button[0], releaseBefore[width].button[0]].includes(w), width + ' button width ' + w)
}

async function checkInteraction(portrait) {
    const page = await openPage({ width: 1440, height: 900 }, { portrait, motion: true })
    if (portrait) {
        await page.waitForSelector('.campaign__model')
        await page.mouse.move(400, 520)
        await page.waitForFunction(
            () => getComputedStyle(document.querySelector('.campaign__model')).transform !== 'none',
            null,
            { timeout: 5000 },
        )
    }
    assert.equal(await page.locator('.pin-spacer,#construction,#after-assembly').count(), 0)
    await page.keyboard.press('Tab')
    const cta = page.locator('.campaign__cta')
    assert.equal(await cta.getAttribute('href'), '#collection')
    await cta.focus()
    await page.keyboard.press('Enter')
    await page.waitForURL('**#collection')
    await page.locator('#frame-search').fill('Tana')
    await page.waitForURL((location) => location.searchParams.get('q') === 'Tana')
    assert.equal(await page.locator('.tile').count(), 1)
    await page.locator('.tile .card-guide').click()
    const guide = page.getByRole('dialog', { name: 'Size guide' })
    await guide.locator('.measure-diagram').waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    await guide.waitFor({ state: 'hidden' })
    await page.close()
}

try {
    for (const [width, height] of [
        [1440, 900],
        [2090, 1176],
        [820, 1180],
        [390, 844],
    ]) {
        const viewport = { width, height }
        const page = await openPage(viewport)
        const row = await measure(page)
        data[width] = row
        if (verify) await checkShowroom(page, row, viewport)
        await page.screenshot({ path: shots + label + '-' + width + '.png' })
        await page
            .locator('.site-footer')
            .evaluate((footer) => footer.scrollIntoView({ block: 'end', behavior: 'instant' }))
        await page.screenshot({ path: shots + label + '-footer-' + width + '.png' })
        await page.close()
        if (verify) {
            const portrait = await openPage(viewport, { portrait: true })
            row.portrait = await measure(portrait)
            checkPortrait(row.portrait, width)
            await portrait.close()
        }
    }
    if (verify) {
        const desktop = data[1440]
        const wide = data[2090]
        assert(Math.abs(wide.hero[0] - wide.cap) <= 1, 'The showroom stops at the collection width limit')
        assert(wide.hero[0] >= desktop.hero[0] && wide.hero[0] / 2090 < desktop.hero[0] / 1440)
        // Exercise the width and aspect-ratio media queries independently.
        for (const viewport of [
            { width: 390, height: 320 },
            { width: 519, height: 320 },
            { width: 550, height: 1000 },
        ]) {
            const compactPage = await openPage(viewport)
            await checkShowroom(compactPage, await measure(compactPage), viewport)
            await compactPage.close()
        }
        await checkInteraction(false)
        await checkInteraction(true)
        assert.deepEqual(errors, [])
        console.log(
            'Showroom imagery, alignment, portrait measurements, product size guide, keyboard, motion and search passed',
        )
    }
    console.log(data)
    writeFileSync(shots + label + '.json', JSON.stringify(data, null, 2))
} finally {
    await browser.close()
}
