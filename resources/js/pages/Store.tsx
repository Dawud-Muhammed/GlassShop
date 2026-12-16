import { ShopHead as Head } from '../components/ShopHead'
import { Link, router, usePage } from '@inertiajs/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Eye, Ruler, Scale, Search, ShoppingCart, SlidersHorizontal, X } from 'lucide-react'
import { HeroSection } from '../components/HeroSection'
import { Badge, Button, Modal, Price } from '../components/ui/Primitives'
import { useCartDrawer } from '../context/CartDrawerContext'
import { Cover, FrameGallery } from '../components/FrameGallery'
import { fitFor, type Listing as Frame } from '../catalog'
import { copy } from '../copy'
import { type FaceWidth, type Shared, money, type Shape } from '../types'

type PriceBand = '' | 'under-3000' | '3000-4000' | 'over-4000'

function readUrlFilters() {
    if (typeof window === 'undefined') {
        return {
            kind: 'all',
            collection: '',
            shape: '',
            material: '',
            width: '',
            price: '' as PriceBand,
            sort: '',
            q: '',
        }
    }
    const p = new URLSearchParams(window.location.search)
    return {
        kind: p.get('kind') === 'optical' ? 'optical' : p.get('kind') === 'sun' ? 'sun' : 'all',
        collection: p.get('collection') || '',
        shape: (p.get('shape') || '') as '' | Shape,
        material: p.get('material') || '',
        width: (p.get('width') || '') as '' | FaceWidth,
        price: (p.get('price') || '') as PriceBand,
        sort: p.get('sort') || '',
        q: p.get('q') || '',
    }
}

export default function Store({ frames }: { frames: Frame[] }) {
    const {
        url,
        props: { shop },
    } = usePage<Shared>()
    const featured = frames.find(
        (f) => f.id === shop.featured_model && f.media.some((m) => m.kind === 'model'),
    )
    const silhouettes = Array.from(new Set(frames.map((f) => f.product.silhouette))).sort()
    const { bagMap, busyIds, updateQuantity } = useCartDrawer()
    const initial = useMemo(() => readUrlFilters(), [])

    const [kind, setKind] = useState<'all' | 'optical' | 'sun'>(initial.kind as 'all' | 'optical' | 'sun')
    const [collection, setCollection] = useState(initial.collection)
    const [shape, setShape] = useState<string>(initial.shape)
    const [material, setMaterial] = useState<string>(initial.material)
    const [width, setWidth] = useState<string>(initial.width)
    const [priceBand, setPriceBand] = useState<PriceBand>(initial.price)
    const [sort, setSort] = useState<string>(initial.sort)
    const [q, setQ] = useState<string>(initial.q)

    const [filtersOpen, setFiltersOpen] = useState(false)
    const [quickFrame, setQuickFrame] = useState<Frame | null>(null)
    const [compareIds, setCompareIds] = useState<number[]>([])
    const [compareOpen, setCompareOpen] = useState(false)

    const searchInputRef = useRef<HTMLInputElement>(null)
    const isInitialMount = useRef(true)

    const materials = useMemo(() => Array.from(new Set(frames.map((f) => f.material))).sort(), [frames])

    useEffect(() => {
        const { hash, searchParams } = new URL(window.location.href)
        if (hash === '#collection' || hash === '#fit') {
            const id = requestAnimationFrame(() => {
                document.querySelector(hash)?.scrollIntoView({ behavior: 'instant' })
                if (searchParams.has('search')) searchInputRef.current?.focus({ preventScroll: true })
            })
            return () => cancelAnimationFrame(id)
        }
    }, [url])

    // Sync filter state to URL via Inertia partial reload (without resetting scroll)
    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false
            return
        }
        const query: Record<string, string> = {}
        if (kind !== 'all') query.kind = kind
        if (shape) query.shape = shape
        if (collection) query.collection = collection
        if (material) query.material = material
        if (width) query.width = width
        if (priceBand) query.price = priceBand
        if (sort) query.sort = sort
        if (q.trim()) query.q = q.trim()

        const timer = window.setTimeout(() => {
            router.get('/', query, {
                only: ['frames'],
                preserveState: true,
                preserveScroll: true,
                replace: true,
            })
        }, 160)

        return () => window.clearTimeout(timer)
    }, [kind, collection, shape, material, width, priceBand, sort, q])

    const visible = useMemo(() => {
        const term = q.toLowerCase().trim()
        const filtered = frames.filter((frame) => {
            if (kind !== 'all' && frame.sun !== (kind === 'sun')) return false
            if (collection && frame.product.collection !== collection) return false
            if (shape && frame.product.silhouette !== shape) return false
            if (material && frame.material !== material) return false
            if (width && fitFor(frame).faceWidth !== width) return false
            if (priceBand === 'under-3000' && frame.price >= 300000) return false
            if (priceBand === '3000-4000' && (frame.price < 300000 || frame.price > 400000)) return false
            if (priceBand === 'over-4000' && frame.price <= 400000) return false
            if (term) {
                const hay = [
                    frame.name,
                    frame.sku,
                    frame.finish,
                    frame.product.silhouette,
                    frame.material,
                    frame.product.brand,
                    frame.product.category,
                    frame.product.collection,
                    frame.size,
                    frame.color_name,
                ]
                    .join(' ')
                    .toLowerCase()
                if (!hay.includes(term)) return false
            }
            return true
        })

        if (sort === 'asc') return [...filtered].sort((a, b) => a.price - b.price)
        if (sort === 'desc') return [...filtered].sort((a, b) => b.price - a.price)
        return filtered
    }, [frames, kind, collection, shape, material, width, priceBand, sort, q])

    const hasActiveFilters = Boolean(
        kind !== 'all' || collection || shape || material || width || priceBand || sort || q.trim(),
    )

    function resetFilters() {
        setKind('all')
        setShape('')
        setCollection('')
        setMaterial('')
        setWidth('')
        setPriceBand('')
        setSort('')
        setQ('')
    }

    function toggleCompare(id: number) {
        setCompareIds((prev) => {
            if (prev.includes(id)) return prev.filter((item) => item !== id)
            if (prev.length >= 3) return [...prev.slice(1), id]
            return [...prev, id]
        })
    }

    const compareFrames = useMemo(
        () => compareIds.map((id) => frames.find((f) => f.id === id)).filter((f): f is Frame => Boolean(f)),
        [compareIds, frames],
    )

    const kinds: ['all' | 'optical' | 'sun', string][] = [
        ['all', copy.kindAll],
        ['optical', copy.kindOptical],
        ['sun', copy.kindSun],
    ]

    return (
        <>
            <Head title="Eyeglasses & sunglasses" />
            <HeroSection />

            <section id="collection" tabIndex={-1} className="collection wrap">
                {featured && (
                    <div className="model-feature">
                        <div>
                            <FrameGallery featured frame={featured} key={featured.id} />
                        </div>
                        <div>
                            <span className="eyebrow">Featured frame</span>
                            <h3>{featured.name}</h3>
                            <p className="measure">{featured.description}</p>
                            <div className="gallery-options">
                                <Link href={'/frames/' + featured.id}>View {featured.name}</Link>
                            </div>
                        </div>
                    </div>
                )}
                <div className="collection-head">
                    <div className="collection-head__title">
                        <h2>
                            {copy.collectionHeading}
                            <span aria-hidden="true">.</span>
                        </h2>
                        <p className="muted measure">{shop.promotion || copy.collectionIntro}</p>
                    </div>
                    <div className="categories" role="group" aria-label="Frame category">
                        {kinds.map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={kind === key}
                                className={kind === key ? 'active' : ''}
                                onClick={() => setKind(key)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {shop.collections.length > 0 && (
                    <div role="group" aria-label="Featured collections" className="gallery-options">
                        {shop.collections.map((item) => (
                            <button
                                type="button"
                                key={item}
                                aria-pressed={item === collection}
                                onClick={() => setCollection(item === collection ? '' : item)}
                            >
                                {item}
                            </button>
                        ))}
                    </div>
                )}
                <div className="filters-bar">
                    <div className="filter-search">
                        <Search size={17} />
                        <input
                            id="frame-search"
                            ref={searchInputRef}
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder={copy.searchPlaceholder}
                            aria-label={copy.searchPlaceholder}
                        />
                        {q && (
                            <button
                                type="button"
                                className="luma-icon-btn"
                                aria-label="Clear search"
                                onClick={() => {
                                    setQ('')
                                    searchInputRef.current?.focus()
                                }}
                            >
                                <X size={16} />
                            </button>
                        )}
                    </div>

                    <button
                        type="button"
                        className="toggle-filters"
                        aria-controls="facets"
                        aria-expanded={filtersOpen}
                        onClick={() => setFiltersOpen(!filtersOpen)}
                    >
                        <SlidersHorizontal size={17} /> Filters
                    </button>
                    <div id="facets" className={`filter-facets${filtersOpen ? ' open' : ''}`}>
                        <select
                            aria-label="Frame shape"
                            value={shape}
                            onChange={(e) => setShape(e.target.value)}
                        >
                            <option value="">All shapes</option>
                            {silhouettes.map((s) => (
                                <option value={s} key={s}>
                                    {s.charAt(0).toUpperCase() + s.slice(1)}
                                </option>
                            ))}
                        </select>

                        <select
                            aria-label="Frame material"
                            value={material}
                            onChange={(e) => setMaterial(e.target.value)}
                        >
                            <option value="">All materials</option>
                            {materials.map((m) => (
                                <option key={m} value={m}>
                                    {m}
                                </option>
                            ))}
                        </select>

                        <select
                            aria-label="Face width"
                            value={width}
                            onChange={(e) => setWidth(e.target.value)}
                        >
                            <option value="">All widths</option>
                            <option value="narrow">Narrow fit</option>
                            <option value="medium">Medium fit</option>
                            <option value="wide">Wide fit</option>
                        </select>

                        <select
                            aria-label="Price range in ETB"
                            value={priceBand}
                            onChange={(e) => setPriceBand(e.target.value as PriceBand)}
                        >
                            <option value="">All prices (ETB)</option>
                            <option value="under-3000">Under ETB 3,000</option>
                            <option value="3000-4000">ETB 3,000 – 4,000</option>
                            <option value="over-4000">Over ETB 4,000</option>
                        </select>

                        <select
                            aria-label="Sort frames"
                            value={sort}
                            onChange={(e) => setSort(e.target.value)}
                        >
                            <option value="">Featured</option>
                            <option value="asc">Lowest price</option>
                            <option value="desc">Highest price</option>
                        </select>
                    </div>
                </div>

                <div className="collection-meta line">
                    <span className="small muted tabular" aria-live="polite">
                        {visible.length} {copy.resultsCount}
                    </span>
                    {hasActiveFilters && (
                        <button type="button" className="filter-reset" onClick={resetFilters}>
                            {copy.clearFilters}
                        </button>
                    )}
                </div>

                {visible.length > 0 ? (
                    <div className="editorial-grid">
                        {visible.map((frame) => {
                            const fit = fitFor(frame)
                            const inCompare = compareIds.includes(frame.id)
                            const inBagQty = bagMap[frame.id] || 0
                            return (
                                <article key={frame.id} className="tile">
                                    <div className="tile-art">
                                        <Link
                                            href={`/products/${frame.product.slug}?sku=${encodeURIComponent(frame.sku)}`}
                                            className="tile-art__link"
                                            aria-label={frame.name}
                                        >
                                            <Cover frame={frame} />
                                        </Link>
                                        <div className="tile-badges">
                                            {frame.stock === 0 && <Badge tone="err">{copy.soldOut}</Badge>}
                                            {frame.stock > 0 && frame.stock <= 3 && (
                                                <Badge tone="warn">{copy.lowStock}</Badge>
                                            )}
                                        </div>
                                        <div className="tile-quick-actions">
                                            <button
                                                type="button"
                                                className="tile-action-btn"
                                                onClick={() => setQuickFrame(frame)}
                                                aria-label={`${copy.quickView} ${frame.name}`}
                                            >
                                                <Eye size={15} />
                                                <span>{copy.quickView}</span>
                                            </button>
                                            <button
                                                type="button"
                                                className={`tile-action-btn ${inCompare ? 'is-selected' : ''}`}
                                                onClick={() => toggleCompare(frame.id)}
                                                aria-pressed={inCompare}
                                                aria-label={`${copy.addToCompare} ${frame.name}`}
                                            >
                                                <Scale size={15} />
                                                <span>
                                                    {inCompare ? copy.removeFromCompare : copy.addToCompare}
                                                </span>
                                            </button>
                                        </div>
                                    </div>

                                    <div className="tile-body">
                                        <div className="tile-line">
                                            <h3>
                                                <Link
                                                    href={`/products/${frame.product.slug}?sku=${encodeURIComponent(frame.sku)}`}
                                                >
                                                    {frame.name}
                                                </Link>
                                            </h3>
                                            <Price amount={money(frame.price)} className="tile-price" />
                                        </div>
                                        <div className="tile-sub">
                                            <span
                                                className="swatch"
                                                style={{ background: frame.color }}
                                                aria-hidden="true"
                                            />
                                            <span>
                                                {frame.finish} ·{' '}
                                                {frame.product.category ||
                                                    (frame.sun ? copy.kindSun : copy.kindOptical)}
                                            </span>
                                            <span className="tabular muted tile-fit">
                                                {frame.fit} mm ({fit.faceWidth})
                                            </span>
                                        </div>
                                        <div className="tile-foot">
                                            <span className="small muted">{frame.material}</span>
                                            {frame.stock > 0 && (
                                                <button
                                                    type="button"
                                                    className="tile-reserve-link"
                                                    disabled={
                                                        busyIds[frame.id] ||
                                                        inBagQty >= Math.min(frame.stock, 10)
                                                    }
                                                    onClick={() =>
                                                        updateQuantity(frame.id, inBagQty + 1, true)
                                                    }
                                                >
                                                    <ShoppingCart size={16} />
                                                    <span>
                                                        {inBagQty > 0
                                                            ? `${inBagQty} ${copy.inBag}`
                                                            : copy.reserveForPickup}
                                                    </span>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            )
                        })}
                    </div>
                ) : (
                    <div className="empty-panel">
                        <h3>{frames.length ? copy.noMatches : copy.noFramesYet}</h3>
                        {frames.length > 0 && (
                            <Button variant="secondary" onClick={resetFilters}>
                                {copy.clearFilters}
                            </Button>
                        )}
                    </div>
                )}
            </section>

            <section className="fit-band" id="fit" data-surface="ink">
                <div className="wrap fit-grid">
                    <div className="fit-copy">
                        <span className="eyebrow row">
                            <Ruler size={17} /> {copy.fitEyebrow}
                        </span>
                        <h2>{copy.fitHeading}</h2>
                        <p className="measure">{copy.fitBody}</p>
                    </div>
                    <dl className="fit-metrics">
                        {[
                            ['51', copy.fitLens],
                            ['19', copy.fitBridge],
                            ['145', copy.fitTemple],
                        ].map(([val, label]) => (
                            <div key={label}>
                                <dd className="tabular">{val}</dd>
                                <dt>{label} (mm)</dt>
                            </div>
                        ))}
                    </dl>
                </div>
            </section>

            {compareFrames.length > 0 && (
                <div className="compare-bar" data-surface="ink" role="region" aria-label={copy.compareBar}>
                    <div className="wrap compare-bar__inner">
                        <div className="compare-bar__items">
                            <span className="eyebrow">
                                {copy.compareBar} ({compareFrames.length}/3)
                            </span>
                            <div className="compare-chips">
                                {compareFrames.map((f) => (
                                    <span key={f.id} className="compare-chip">
                                        <span className="swatch" style={{ background: f.color }} />
                                        {f.name}
                                        <button
                                            type="button"
                                            aria-label={`Remove ${f.name} from compare`}
                                            onClick={() => toggleCompare(f.id)}
                                        >
                                            <X size={13} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        </div>
                        <div className="compare-bar__actions">
                            <button type="button" className="compare-clear" onClick={() => setCompareIds([])}>
                                {copy.compareClear}
                            </button>
                            <Button onClick={() => setCompareOpen(true)} disabled={compareFrames.length < 2}>
                                {copy.compareOpen}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {quickFrame && (
                <Modal title={quickFrame.name} onClose={() => setQuickFrame(null)}>
                    <div className="quick-view">
                        <div className="quick-view__art">
                            <Cover frame={quickFrame} />
                        </div>
                        <div className="quick-view__meta">
                            <div className="line">
                                <span className="eyebrow">
                                    {quickFrame.sku} · {quickFrame.product.silhouette}
                                </span>
                                <Price amount={money(quickFrame.price)} className="quick-view__price" />
                            </div>
                            <p>{quickFrame.description}</p>
                            <dl className="specs-list">
                                <div>
                                    <dt>Finish</dt>
                                    <dd className="row">
                                        <span className="swatch" style={{ background: quickFrame.color }} />
                                        {quickFrame.finish}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Material</dt>
                                    <dd>{quickFrame.material}</dd>
                                </div>
                                <div>
                                    <dt>Measurements</dt>
                                    <dd className="tabular">{quickFrame.fit} mm</dd>
                                </div>
                            </dl>
                            <div className="quick-view__actions">
                                <Button
                                    full
                                    disabled={
                                        !quickFrame.stock ||
                                        (bagMap[quickFrame.id] || 0) >= Math.min(quickFrame.stock, 10)
                                    }
                                    onClick={() => {
                                        updateQuantity(quickFrame.id, (bagMap[quickFrame.id] || 0) + 1, true)
                                        setQuickFrame(null)
                                    }}
                                >
                                    <ShoppingCart size={16} />
                                    {quickFrame.stock ? copy.reserveForPickup : copy.soldOut}
                                </Button>
                                <Link
                                    href={`/frames/${quickFrame.id}`}
                                    className="luma-btn luma-btn--secondary luma-btn--full"
                                >
                                    View details &amp; sizing
                                </Link>
                            </div>
                        </div>
                    </div>
                </Modal>
            )}

            {compareOpen && compareFrames.length >= 2 && (
                <Modal title={copy.compareBar} onClose={() => setCompareOpen(false)} wide>
                    <div
                        className="compare-table-wrap"
                        tabIndex={0}
                        role="region"
                        aria-label="Frame specifications"
                    >
                        <table className="compare-table">
                            <thead>
                                <tr>
                                    <th>Specification</th>
                                    {compareFrames.map((f) => (
                                        <th key={f.id}>
                                            <div className="compare-thumb">
                                                <Cover frame={f} />
                                            </div>
                                            <Link
                                                href={`/frames/${f.id}`}
                                                onClick={() => setCompareOpen(false)}
                                            >
                                                {f.name}
                                            </Link>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <th>Price</th>
                                    {compareFrames.map((f) => (
                                        <td key={f.id} className="tabular">
                                            <strong>{money(f.price)}</strong>
                                        </td>
                                    ))}
                                </tr>
                                <tr>
                                    <th>Finish</th>
                                    {compareFrames.map((f) => (
                                        <td key={f.id}>
                                            <span className="row">
                                                <span className="swatch" style={{ background: f.color }} />
                                                {f.finish}
                                            </span>
                                        </td>
                                    ))}
                                </tr>
                                <tr>
                                    <th>Silhouette</th>
                                    {compareFrames.map((f) => (
                                        <td key={f.id} style={{ textTransform: 'capitalize' }}>
                                            {f.product.silhouette}
                                        </td>
                                    ))}
                                </tr>
                                <tr>
                                    <th>Material</th>
                                    {compareFrames.map((f) => (
                                        <td key={f.id}>{f.material}</td>
                                    ))}
                                </tr>
                                <tr>
                                    <th>Fit (mm)</th>
                                    {compareFrames.map((f) => {
                                        const parsed = fitFor(f)
                                        return (
                                            <td key={f.id} className="tabular">
                                                {f.fit} ({parsed.faceWidth})
                                            </td>
                                        )
                                    })}
                                </tr>
                                <tr>
                                    <th>Availability</th>
                                    {compareFrames.map((f) => (
                                        <td key={f.id}>
                                            {f.stock > 0 ? `${f.stock} ready in store` : copy.soldOut}
                                        </td>
                                    ))}
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </Modal>
            )}
        </>
    )
}
