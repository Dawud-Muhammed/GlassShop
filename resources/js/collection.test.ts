import { describe, expect, it } from 'vitest'
import type { Listing } from './catalog'
import { catalogue, emptyFilters, filterUrl, readFilters, pageSize } from './collection'
import { legacyRegion } from './region'

function listing(id: number, price: number, product = id) {
    return {
        id,
        sku: 'Frame / ' + id,
        name: 'Light',
        material: 'Acetate',
        price,
        finish: 'Ocean',
        sun: false,
        fit: '51-19-145',
        lens_width: 51,
        locations: [{ id: 1, name: 'North' }],
        product: {
            id: product,
            category: 'Eyeglasses',
            silhouette: 'Round',
            slug: 'light',
            specifications: { Lens: 'Clear' },
        },
    } as unknown as Listing
}
describe('Collection search and navigation', () => {
    it('restores selected filters and encodes the URL without leaving a stale page or focus flag', () => {
        const filters = {
            ...emptyFilters,
            kind: 'sun' as const,
            q: 'A & B',
            shape: 'Round',
            branch: '2',
            sort: 'desc',
        }
        const url = filterUrl(filters, 3, '?glass=enhanced&search=1')
        expect(url).toContain('glass=enhanced')
        expect(url).not.toContain('search')
        expect(readFilters(url.slice(1))).toEqual({ filters, page: 3 })
        expect(filterUrl(emptyFilters, 1, url.slice(1))).toBe('/?glass=enhanced')
        expect(readFilters('?kind=invalid&page=-1')).toEqual({ filters: emptyFilters, page: 1 })
    })
    it('matches every facet on the same SKU and sorts only published choices', () => {
        const first = listing(1, 300000)
        const second = { ...listing(2, 400000, 1), size: 'Wide', locations: [{ id: 2, name: 'South' }] }
        const index = catalogue([first, second, listing(3, 350000)], legacyRegion)
        expect(index.facets.map((f) => f.label)).toEqual([
            'Shape',
            'Material',
            'Width',
            'Color',
            'Size',
            'Branch',
            'Price',
            'Featured',
        ])
        expect(index.match({ ...emptyFilters, q: 'frame / 2', branch: '1' }).size).toBe(0)
        expect(
            index
                .match({
                    ...emptyFilters,
                    q: 'CLEAR',
                    material: 'Acetate',
                    color: 'Ocean',
                    branch: '2',
                    size: 'Wide',
                    width: 'medium',
                })
                .get(1),
        ).toEqual([second])
        expect([...index.match({ ...emptyFilters, sort: 'desc' }).values()]).toEqual([
            [second, first],
            [expect.objectContaining({ id: 3 })],
        ])
    })
    it('displays prices and checks inclusive bounds in the active currency precision', () => {
        const shop = { ...legacyRegion, currency: 'BHD', precision: 3 }
        const index = catalogue(
            [2999999, 3000000, 4000000, 4000001].map((amount, i) => listing(i, amount)),
            shop,
        )
        expect(index.facets[6].values[0][1]).toBe('Under 3,000 BHD')
        expect([...index.match({ ...emptyFilters, price: '3000-4000' }).keys()]).toEqual([1, 2])
        expect([...index.match({ ...emptyFilters, price: 'under-3000' }).keys()]).toEqual([0])
        expect([...index.match({ ...emptyFilters, price: 'over-4000' }).keys()]).toEqual([3])
    })
    it('counts products once when a variant straddles a page boundary', () => {
        const frames = Array.from({ length: pageSize + 1 }, (_, i) => listing(i, 100000))
        const index = catalogue([...frames, listing(96, 150000, pageSize - 1)], legacyRegion)
        const results = index.match(emptyFilters)
        expect(results.size).toBe(pageSize + 1)
        expect(results.get(pageSize - 1)).toHaveLength(2)
    })
})
