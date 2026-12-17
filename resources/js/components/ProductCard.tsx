import { Link, router, usePage } from '@inertiajs/react'
import { useRef, useState, type ReactNode, memo } from 'react'
import { Check, Heart, Hourglass, Ruler, ShoppingBag } from 'lucide-react'
import type { Listing } from '../catalog'
import { money, type Shared } from '../types'
import {
    availableAt,
    finishLabel,
    isAccessory,
    optionSize,
    productHref,
    productOptions,
} from './productOptions'
import { useCartDrawer } from '../context/CartDrawerContext'
import { Modal } from './ui/Primitives'
import { FrameFallback, photoSources, productPhotos, usePhotoSwipe } from './FrameGallery'
import { ShopMark } from './ShopMark'
import '../../css/card.css'

export { isAccessory, optionSize, productHref }

export function SaveFrame({ frame }: { frame: Listing }) {
    const {
        component,
        props: { saved = [] },
    } = usePage<Shared>()
    const active = saved.includes(frame.id)
    const [pending, setPending] = useState(false)
    const [error, setError] = useState('')
    const label =
        (pending ? 'Updating favorites' : active ? 'Remove from saved items' : 'Save to favorites') +
        ' · ' +
        frame.name +
        ' ' +
        frame.sku
    function toggle() {
        if (pending) return
        setError('')
        setPending(true)
        let handled = false
        router.put(
            '/saved/' + frame.id,
            { saved: !active },
            {
                preserveScroll: true,
                preserveState: true,
                only: ['saved', 'success', 'errors', ...(component === 'Saved' ? ['frames', 'retired'] : [])],
                onSuccess: () => {
                    handled = true
                },
                onError: (errors) => {
                    handled = true
                    setError(errors.saved || 'Could not save this change. Try again.')
                },
                onFinish: () => {
                    setPending(false)
                    if (!handled) setError('Update interrupted. Check saved items and try again.')
                },
            },
        )
    }
    return (
        <>
            <button
                className="save-frame"
                type="button"
                disabled={pending}
                title={label}
                aria-label={label}
                aria-pressed={active}
                aria-busy={pending}
                onClick={toggle}
            >
                {pending ? (
                    <Hourglass aria-hidden />
                ) : (
                    <Heart fill={active ? 'currentColor' : 'none'} aria-hidden />
                )}
            </button>
            {error && (
                <small className="card-error" role="alert">
                    {error}
                </small>
            )}
        </>
    )
}

export function SizeGuide({ frame }: { frame: Listing }) {
    const [open, setOpen] = useState(false)
    const { shop } = usePage<Shared>().props
    const dimensions = [
        [shop.dimensions.lens_width, frame.lens_width, 'Across one lens'],
        [shop.dimensions.bridge_width, frame.bridge_width, 'The gap between lenses'],
        [shop.dimensions.temple_length, frame.temple_length, 'From the hinge to the tip of the arm'],
        [shop.dimensions.frame_width, frame.frame_width, 'Across the entire front, edge to edge'],
        [shop.dimensions.lens_height, frame.lens_height, 'Top to bottom of one lens'],
    ]
    return (
        <>
            <button className="card-guide" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
                <Ruler aria-hidden /> Size guide
            </button>
            {open && (
                <Modal title="Size guide" onClose={() => setOpen(false)}>
                    <p>
                        {frame.name} · {frame.sku}
                    </p>
                    <p>
                        {frame.size
                            ? 'Size ' + frame.size + ' is the listed size for this finish.'
                            : frame.lens_width
                              ? 'Size ' + frame.lens_width + ' is the width of one lens in millimeters.'
                              : 'Measurements are shown in millimeters where available.'}
                    </p>
                    <svg
                        viewBox="0 0 350 175"
                        aria-label="Front and side diagrams of the five frame measurements"
                        role="img"
                        className="measure-diagram"
                    >
                        <g stroke="currentColor" fill="none" strokeWidth="3">
                            <rect x="45" y="37" width="110" height="62" rx="27" />
                            <rect x="195" y="37" width="110" height="62" rx="27" />
                            <path d="M155 60q20-19 40 0M34 54h11m260 0h11M45 138h205q16 0 24 8l31 19" />
                        </g>
                        <path
                            stroke="var(--rose)"
                            fill="none"
                            strokeWidth="2"
                            d="M45 27V17m0 5h110m0-5v10M155 80v10m0-5h40m0-5v10M45 152v10m0-5h228m0-5v10M34 106v10m0-5h282m0-5v10M321 37h10m-5 0v62m-5 0h10"
                        />
                        <g fontWeight="800" fontSize="14" fill="currentColor">
                            <text x="96" y="16">
                                1
                            </text>
                            <text x="171" y="79">
                                2
                            </text>
                            <text x="157" y="153">
                                3
                            </text>
                            <text x="171" y="126">
                                4
                            </text>
                            <text x="334" y="71">
                                5
                            </text>
                        </g>
                    </svg>
                    <dl className="measure-list">
                        {dimensions.map(([name, value, description], i) => (
                            <div key={i}>
                                <dt>
                                    {i + 1}. {name}
                                    {value ? ' · ' + value + ' mm' : ''}
                                </dt>
                                <dd>{description}</dd>
                            </div>
                        ))}
                    </dl>
                    <p>
                        Compare these frame dimensions in millimeters with a pair that fits. Your prescription
                        describes the lenses separately.
                    </p>
                    {shop.size_guide && <p>{shop.size_guide}</p>}
                </Modal>
            )}
        </>
    )
}

const CardGallery = memo(function CardGallery({ frame, branch }: { frame: Listing; branch?: string }) {
    const photos = productPhotos(frame)
    const [position, select] = useState(0)
    const [failed, setFailed] = useState<string[]>([])
    const swiped = useRef(false)
    const active = photos[position] || photos[0]
    const usable = photos.filter((p) => !failed.includes(p.asset))
    const current = usable.includes(active) ? active : usable[0]
    function move(delta: number) {
        if (usable.length < 2) return
        const index = (usable.indexOf(current) + delta + usable.length) % usable.length
        const next = photos.indexOf(usable[index])
        select(next)
        return next
    }
    const swipe = usePhotoSwipe((delta) => {
        swiped.current = true
        move(delta)
    })
    return (
        <div
            className="card-gallery"
            onKeyDown={(e) => {
                if (usable.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
                e.preventDefault()
                const next = move(e.key === 'ArrowLeft' ? -1 : 1)
                if (next !== undefined && e.target instanceof HTMLButtonElement) {
                    const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('.card-dots button')
                    buttons[next]?.focus({ preventScroll: true })
                }
            }}
        >
            <Link
                className="card-photo"
                href={productHref(frame, branch)}
                aria-label={'View ' + frame.name + ' · ' + frame.sku}
                {...(photos.length > 1 && swipe)}
                onClick={(e) => {
                    if (swiped.current && e.detail) {
                        e.preventDefault()
                        swiped.current = false
                    }
                }}
                onPointerDown={() => {
                    swiped.current = false
                }}
            >
                {current ? (
                    <img
                        key={current.asset}
                        {...photoSources(current, '(max-width:680px) 94vw,(max-width:1020px) 46vw, 410px')}
                        alt={current.alt || frame.name}
                        loading="lazy"
                        decoding="async"
                        onError={() => setFailed((previous) => [...previous, current.asset])}
                    />
                ) : (
                    <FrameFallback frame={frame} />
                )}
            </Link>
            {failed.length > 0 && (
                <button type="button" className="retry-photo" onClick={() => setFailed([])}>
                    Photo unavailable · Retry
                </button>
            )}
            {photos.length > 1 && (
                <div className="card-dots" role="group" aria-label="Product photos">
                    {photos.map((m, i) => (
                        <button
                            key={m.asset}
                            type="button"
                            aria-label={'Photo ' + (i + 1) + ' of ' + photos.length + ' · ' + m.alt}
                            aria-pressed={m === current}
                            disabled={failed.includes(m.asset)}
                            onClick={() => select(i)}
                        />
                    ))}
                    <span className="sr" aria-live="polite">
                        {current?.alt}
                    </span>
                </div>
            )}
        </div>
    )
})

type Selection = {
    variants: Listing[]
    branch?: string
    onSelect: (frame: Listing) => void
}

export function VariantOptions({ frame, variants, branch, onSelect }: Selection & { frame: Listing }) {
    const { colors, sizes, matches } = productOptions(frame, variants, branch)
    const accessory = isAccessory(frame)
    const missingSize = sizes.some(({ next }) => !next)
    const missingColor = colors.length > 1 && colors.some(({ next }) => !next)
    return (
        <>
            {colors.length > 1 && (
                <div className="card-colors" role="group" aria-label="Color and finish">
                    {colors.map(({ label, color, active, next }) => (
                        <button
                            type="button"
                            key={label}
                            aria-label={label}
                            title={
                                next
                                    ? label
                                    : label + (branch ? ' · Unavailable at this branch' : ' · Sold out')
                            }
                            disabled={!next}
                            aria-pressed={active}
                            onClick={() => next && !active && onSelect(next)}
                        >
                            <span style={{ backgroundColor: color }} />
                            {active && <Check aria-hidden />}
                        </button>
                    ))}
                </div>
            )}
            {!accessory && (
                <div className="card-sizes">
                    {sizes.length > 0 && (
                        <div className="card-size-options" role="group" aria-label="Size">
                            <span>Size</span>
                            {sizes.map(({ size, active, next }) => (
                                <button
                                    className="card-size"
                                    type="button"
                                    key={size}
                                    disabled={!next}
                                    title={next ? next.sku : 'Unavailable in this finish or branch'}
                                    aria-pressed={active}
                                    onClick={() => next && !active && onSelect(next)}
                                >
                                    {size}
                                </button>
                            ))}
                        </div>
                    )}
                    <SizeGuide frame={frame} />
                </div>
            )}
            {matches.length > 1 && (
                <label className="card-skus">
                    Choose SKU
                    <select
                        value={frame.id}
                        onChange={(event) => {
                            const next = matches.find((v) => v.id === Number(event.target.value))
                            if (next) onSelect(next)
                        }}
                    >
                        {matches.map((variant) => (
                            <option
                                key={variant.id}
                                value={variant.id}
                                disabled={!availableAt(variant, branch)}
                            >
                                {variant.sku}
                                {availableAt(variant, branch) ? '' : ' · Unavailable'}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {(missingColor || missingSize) && (
                <small className="card-note">Crossed options are unavailable in this finish or branch.</small>
            )}
            {variants.length > 1 && (
                <small className="card-note" aria-live="polite">
                    {frame.sku}
                    {frame.locations
                        ?.filter((location) => !branch || String(location.id) === branch)
                        .map((location) => ' · ' + location.name)}
                </small>
            )}
        </>
    )
}

type Purchase = { frame: Listing; branch?: string }

export function AddToBag({ frame, branch }: Purchase) {
    const { bagMap, busyIds, updateQuantity } = useCartDrawer()
    const [error, setError] = useState<{ id: number; message: string }>()
    const message = error?.id === frame.id ? error.message : ''
    const count = bagMap[frame.id] || 0
    const busy = !!busyIds[frame.id]
    const pending = Object.values(busyIds).some(Boolean)
    const full = count >= Math.min(10, frame.stock)
    const available = availableAt(frame, branch)
    const label = busy
        ? 'Adding…'
        : !available
          ? branch && frame.stock > 0
              ? 'Unavailable at this branch'
              : 'Sold out'
          : full
            ? 'Bag limit reached'
            : message
              ? 'Retry'
              : count
                ? 'Add another · ' + count + ' in bag'
                : 'Add to bag'
    return (
        <>
            {message && (
                <small role="alert" className="card-error">
                    {message}
                </small>
            )}
            <button
                type="button"
                className="card-buy"
                disabled={!available || pending || full}
                title={pending && !busy ? 'Another bag update is in progress' : undefined}
                aria-busy={busy}
                onClick={() => {
                    setError(undefined)
                    updateQuantity(frame.id, count + 1, {
                        openDrawer: true,
                        price: frame.price,
                        branch,
                        fail: (message) => setError({ id: frame.id, message }),
                    })
                }}
            >
                {busy ? (
                    <Hourglass aria-hidden />
                ) : count ? (
                    <Check aria-hidden />
                ) : (
                    <ShoppingBag aria-hidden />
                )}
                {label}
            </button>
        </>
    )
}

type Props = {
    variants: Listing[]
    compact?: boolean
    branch?: string
    actions?: (frame: Listing) => ReactNode
    selectedId?: number
    onSelect?: (frame: Listing) => void
}

export function ProductCard({ variants, compact, branch, actions, selectedId, onSelect }: Props) {
    const { shop } = usePage<Shared>().props
    const [id, setId] = useState<number>()
    const frame =
        variants.find((f) => f.id === (selectedId ?? id)) ||
        variants.find((f) => availableAt(f, branch)) ||
        variants[0]
    const { product } = frame
    const accessory = isAccessory(frame)
    const select = (variant: Listing) => {
        setId(variant.id)
        onSelect?.(variant)
    }
    return (
        <article
            className={'tile product-card' + (compact ? ' product-card--compact' : '')}
            aria-label={frame.name}
        >
            <div className="card-studio">
                <div className="card-brand">
                    <span aria-hidden="true">
                        <ShopMark logoUrl={shop.logoUrl} />
                    </span>
                    <SaveFrame key={frame.id} frame={frame} />
                </div>
                <CardGallery key={frame.id} frame={frame} branch={branch} />
                <div className="card-details">
                    <span className="card-collection">
                        {product.category || (frame.sun ? 'Sunglasses' : 'Eyeglasses')}
                    </span>
                    <div className="card-title">
                        <h3>
                            <Link href={productHref(frame, branch)}>{frame.name}</Link>
                        </h3>
                        <strong className="tabular" aria-live="polite">
                            {money(frame.price)}
                            {frame.discount_price != null && frame.price < frame.selling_price && (
                                <del>{money(frame.selling_price)}</del>
                            )}
                        </strong>
                    </div>
                    <p className="card-spec">
                        {[finishLabel(frame), frame.material, !accessory && product.silhouette]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                    <VariantOptions frame={frame} variants={variants} branch={branch} onSelect={select} />
                </div>
                <AddToBag frame={frame} branch={branch} />
                {actions?.(frame)}
            </div>
        </article>
    )
}
