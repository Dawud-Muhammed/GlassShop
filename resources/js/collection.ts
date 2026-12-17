import { fitFor, type Listing } from './catalog'
import { optionSize, isAccessory } from './components/productOptions'
import { minor, money, type Region } from './region'

export const pageSize = 24
export const emptyFilters = {
    kind: 'all' as 'all' | 'optical' | 'sun',
    q: '',
    collection: '',
    shape: '',
    material: '',
    width: '',
    color: '',
    size: '',
    branch: '',
    price: '',
    sort: '',
}
export type Filters = typeof emptyFilters
export type Facet = {
    key: Exclude<keyof Filters, 'q' | 'kind' | 'collection'>
    label: string
    name: string
    values: [string, string][]
}

export function readFilters(search: string) {
    const params = new URLSearchParams(search)
    const filters = { ...emptyFilters }
    for (const k of Object.keys(filters) as (keyof Filters)[]) {
        const value = params.get(k)
        if (k === 'kind') filters.kind = value === 'sun' || value === 'optical' ? value : 'all'
        else filters[k] = value || ''
    }
    return { filters, page: Math.max(1, Number.parseInt(params.get('page') || '', 10) || 1) }
}
export function filterUrl(filters: Filters, page: number, search: string) {
    const params = new URLSearchParams(search)
    params.delete('search')
    for (const [key, value] of Object.entries(filters)) {
        if (!value.trim() || (key === 'kind' && value === 'all')) params.delete(key)
        else params.set(key, value.trim())
    }
    if (page > 1) params.set('page', String(page))
    else params.delete('page')
    return '/' + (params.size ? '?' + params.toString() : '')
}
export function catalogue(frames: Listing[], shop: Region) {
    const lower = minor('3000', shop),
        upper = minor('4000', shop)
    const branches = new Map<string, string>()
    const index = frames.map((frame) => {
        const { product: p } = frame
        for (const l of frame.locations || []) branches.set(String(l.id), l.name)
        return {
            frame,
            width: isAccessory(frame) ? '' : fitFor(frame).faceWidth,
            color: frame.color_name || frame.finish,
            size: optionSize(frame),
            text: [
                frame.name,
                frame.sku,
                p.slug,
                p.manufacturer,
                frame.fit_note,
                ...Object.values(p.specifications ?? {}),
                frame.finish,
                p.silhouette,
                frame.material,
                p.brand,
                p.category,
                p.collection,
                frame.size,
                frame.color_name,
            ]
                .join(' ')
                .toLowerCase(),
        }
    })
    function choices(project: (entry: (typeof index)[number]) => string): [string, string][] {
        return [...new Set(index.map(project).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
            .map((value) => [value, value.charAt(0).toUpperCase() + value.slice(1)])
    }
    const facets: Facet[] = [
        {
            key: 'shape',
            label: 'Shape',
            name: 'Frame shape',
            values: choices((x) => x.frame.product.silhouette),
        },
        {
            key: 'material',
            label: 'Material',
            name: 'Frame material',
            values: choices((x) => x.frame.material),
        },
        { key: 'width', label: 'Width', name: 'Face width', values: choices((x) => x.width) },
        { key: 'color', label: 'Color', name: 'Color', values: choices((x) => x.color) },
        {
            key: 'size',
            label: 'Size',
            name: 'Size',
            values: choices((x) => (isAccessory(x.frame) ? '' : x.size)),
        },
        { key: 'branch', label: 'Branch', name: 'Available branch', values: [...branches] },
        {
            key: 'price',
            label: 'Price',
            name: 'Price range in ' + shop.currency,
            values: [
                ['under-3000', 'Under ' + money(lower, shop)],
                ['3000-4000', money(lower, shop) + ' – ' + money(upper, shop)],
                ['over-4000', 'Over ' + money(upper, shop)],
            ],
        },
        {
            key: 'sort',
            label: 'Featured',
            name: 'Sort frames',
            values: [
                ['asc', 'Lowest price'],
                ['desc', 'Highest price'],
            ],
        },
    ]
    function match(f: Filters) {
        const q = f.q.toLowerCase().trim()
        const results = index.filter(({ frame: v, width, color, size, text }) => {
            if (f.kind !== 'all' && v.sun !== (f.kind === 'sun')) return false
            if (f.collection && v.product.collection !== f.collection) return false
            if (f.material && v.material !== f.material) return false
            if (f.shape && v.product.silhouette !== f.shape) return false
            if (
                (f.width && f.width !== width) ||
                (f.color && f.color !== color) ||
                (f.size && f.size !== size)
            )
                return false
            if (f.branch && !v.locations?.some((l) => String(l.id) === f.branch)) return false
            if (
                (f.price === 'under-3000' && v.price >= lower) ||
                (f.price === 'over-4000' && v.price <= upper) ||
                (f.price === '3000-4000' && (v.price < lower || v.price > upper))
            )
                return false
            return !q || text.includes(q)
        })
        if (f.sort === 'asc' || f.sort === 'desc')
            results.sort((a, b) => (a.frame.price - b.frame.price) * (f.sort === 'asc' ? 1 : -1))
        const groups = new Map<number, Listing[]>()
        for (const { frame } of results) {
            const id = frame.product.id
            const group = groups.get(id)
            if (group) group.push(frame)
            else groups.set(id, [frame])
        }
        return groups
    }
    return { facets, match }
}
