import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CollectionTabs } from './CollectionTabs'
import { frameBudget, watchFrameBudget } from './frame-budget'

describe('Collection tabs', () => {
    it('keeps the selected native buttons and text independent of graphics or a browser', () => {
        const html = renderToStaticMarkup(
            <CollectionTabs
                value="optical"
                options={[
                    ['all', 'All frames'],
                    ['optical', 'Eyeglasses'],
                    ['sun', 'Sunglasses'],
                ]}
                onChange={() => {}}
            />,
        )
        expect(html).toContain('role="radiogroup"')
        expect(html).toContain('aria-label="Frame category"')
        expect(html.match(/<button /g)).toHaveLength(3)
        expect(html.match(/role="radio"/g)).toHaveLength(3)
        expect(html.match(/aria-checked="true"/g)).toHaveLength(1)
        expect(html).toMatch(/<button [^>]*aria-checked="true"[^>]*>[^]*?data-glass-highlight[^]*?Eyeglasses/)
        expect(html).not.toContain('<canvas')
    })
})

describe('Automatic glass frame budget', () => {
    afterEach(() => vi.unstubAllGlobals())

    it.each([60, 90, 120, 144])(
        'requires more than 10%% missed in two consecutive seconds at %i Hz',
        (hz) => {
            const overBudget = frameBudget(0)
            const samples = (second: number, dropped: number) => {
                let result = false
                for (let i = 1; i <= hz; i++) {
                    if (i <= dropped * 2 && i % 2 === 1) continue
                    result = overBudget(second * 1000 + (i * 1000) / hz)
                }
                return result
            }
            const limit = Math.floor(hz * 0.1)
            expect(samples(0, limit + 1)).toBe(false)
            expect(samples(1, limit)).toBe(false)
            expect(samples(2, limit + 1)).toBe(false)
            expect(samples(3, limit + 1)).toBe(true)
        },
    )

    it('stops when idle, hidden or unmounted and ignores hidden input', () => {
        const controller = new AbortController()
        const events = new EventTarget()
        const page = Object.assign(new EventTarget(), { hidden: false })
        const raf = vi.fn().mockReturnValue(42)
        const cancel = vi.fn()
        vi.stubGlobal('document', page)
        vi.stubGlobal('window', events)
        vi.stubGlobal('requestAnimationFrame', raf)
        vi.stubGlobal('cancelAnimationFrame', cancel)
        const fallback = vi.fn()
        watchFrameBudget(controller.signal, fallback)
        expect(raf).not.toHaveBeenCalled()
        events.dispatchEvent(new Event('scroll'))
        events.dispatchEvent(new Event('pointermove'))
        expect(raf).toHaveBeenCalledTimes(1)
        raf.mock.calls[0][0](performance.now() + 500)
        expect(raf).toHaveBeenCalledTimes(1)
        events.dispatchEvent(new Event('wheel'))
        page.hidden = true
        page.dispatchEvent(new Event('visibilitychange'))
        events.dispatchEvent(new Event('wheel'))
        expect(raf).toHaveBeenCalledTimes(2)
        expect(cancel).toHaveBeenCalledWith(42)
        page.hidden = false
        events.dispatchEvent(new Event('input'))
        controller.abort()
        events.dispatchEvent(new Event('keydown'))
        expect(raf).toHaveBeenCalledTimes(3)
        expect(fallback).not.toHaveBeenCalled()
    })
})
