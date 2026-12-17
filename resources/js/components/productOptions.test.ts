import { describe, expect, it } from 'vitest'
import type { Listing } from '../catalog'
import {
    availableAt,
    finishLabel,
    isAccessory,
    optionSize,
    productHref,
    productOptions,
} from './productOptions'

function sample(id: number, finish: string, width: number, stock = 2): Listing {
    return {
        id,
        sku: 'SAMPLE / ' + id,
        stock,
        available: true,
        active: true,
        product: { category: 'Eyeglasses', slug: 'sample' },
        finish,
        color_name: finish,
        lens_width: width,
        locations: [{ id: 1, name: 'North' }],
    } as Listing
}

describe('Card and quick view SKU selection', () => {
    const blue = sample(1, 'Blue', 51)
    const clear = sample(2, 'Clear', 49)
    const larger = sample(3, 'Clear', 51)
    const elsewhere = { ...larger, locations: [{ id: 2, name: 'South' }] }
    const soldOut = sample(4, 'Red', 49, 0)

    it('keeps the current size across finishes and uses another available size only if needed', () => {
        const options = productOptions(blue, [blue, clear, larger, soldOut])
        expect(options.colors.map((c) => c.next?.id)).toEqual([1, 3, undefined])
        expect(options.sizes.map((s) => s.size)).toEqual(['49', '51'])
        expect(options.sizes.map((s) => s.next?.id)).toEqual([undefined, 1])
        const atNorth = productOptions(blue, [blue, clear, elsewhere], '1')
        expect(atNorth.colors[1].next).toBe(clear)
        expect(productOptions(clear, [blue, clear, elsewhere], '1').sizes[1].next).toBeUndefined()
    })

    it('rejects deactivated, unsellable, sold out and out-of-branch options', () => {
        expect(availableAt(blue, '1')).toBe(true)
        for (const item of [{ ...blue, active: false }, { ...blue, available: false }, soldOut, elsewhere]) {
            expect(availableAt(item, '1')).toBe(false)
        }
    })

    it('distinguishes named sizes from lens widths and keeps the exact SKU in product links', () => {
        expect(optionSize(blue)).toBe('51')
        expect(optionSize({ ...blue, size: 'Small' })).toBe('Small')
        expect(finishLabel(blue)).toBe('Blue')
        expect(finishLabel({ ...blue, color_name: 'Navy' })).toBe('Navy · Blue')
        expect(productHref(blue)).toBe('/products/sample?sku=SAMPLE%20%2F%201')
    })

    it('keeps same-size variants selectable and omits optical sizes on accessories', () => {
        const other = sample(5, 'Blue', 51)
        expect(productOptions(blue, [blue, clear, other]).matches).toEqual([blue, other])
        expect(productHref(blue, '2')).toBe('/products/sample?sku=SAMPLE%20%2F%201&branch=2')
        const item = { ...blue, product: { ...blue.product, category: 'Accessories' } }
        expect(isAccessory(item)).toBe(true)
        expect(productOptions(item, [item]).sizes).toEqual([])
    })
})
