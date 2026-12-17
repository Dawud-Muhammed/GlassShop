import type { Listing } from '../catalog'

export const isAccessory = (frame: Listing) => /^accessor(y|ies)$/i.test(frame.product.category || '')
export const optionSize = (frame: Listing) => String(frame.size || frame.lens_width || '')
export const finishLabel = (frame: Listing) =>
    [frame.color_name, frame.finish].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ')

export const availableAt = (frame: Listing, branch?: string) =>
    frame.active &&
    frame.available !== false &&
    frame.stock > 0 &&
    (!branch || !!frame.locations?.some((location) => String(location.id) === branch))

export const productHref = (frame: Listing, branch?: string) =>
    '/products/' +
    frame.product.slug +
    '?sku=' +
    encodeURIComponent(frame.sku) +
    (branch ? '&branch=' + encodeURIComponent(branch) : '')

// A finish can have a different range of sizes. Switch the entire SKU in one
// action, preferring the current size when it is sold in the next finish.
export function productOptions(frame: Listing, variants: Listing[], branch?: string) {
    const colors = new Map<string, Listing[]>()
    const sizes = new Set<string>()
    for (const variant of variants) {
        const label = finishLabel(variant)
        const options = colors.get(label)
        if (options) options.push(variant)
        else colors.set(label, [variant])
        const size = optionSize(variant)
        if (size && !isAccessory(variant)) sizes.add(size)
    }
    const selected = finishLabel(frame)
    const current = colors.get(selected) || []
    const currentSize = optionSize(frame)
    const available = (variant: Listing) => availableAt(variant, branch)
    return {
        colors: Array.from(colors, ([label, options]) => {
            const next =
                options.find((f) => optionSize(f) === currentSize && available(f)) || options.find(available)
            return { label, color: options[0].color, active: label === selected, next }
        }),
        sizes: Array.from(sizes)
            .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
            .map((size) => ({
                size,
                active: size === currentSize,
                next: current.find((v) => optionSize(v) === size && available(v)),
            })),
        matches: current.filter((v) => isAccessory(frame) || optionSize(v) === currentSize),
    }
}
