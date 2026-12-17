import { ShopHead as Head } from '../components/ShopHead'
import { Link, router, usePage, useRemember } from '@inertiajs/react'
import { useDeferredValue, useEffect, useMemo, useRef, useState, memo, useCallback } from 'react'
import { Eye, Columns2, X } from 'lucide-react'
import { HeroSection } from '../components/HeroSection'
import { Button, Modal, Price } from '../components/ui/Primitives'
import { ProductCard, AddToBag, VariantOptions, productHref, isAccessory } from '../components/ProductCard'
import { CollectionControls } from '../components/CollectionControls'
import { catalogue, readFilters, filterUrl, emptyFilters, pageSize, type Filters } from '../collection'
import { Cover, FrameGallery } from '../components/FrameGallery'
import { fitFor, type Listing as Frame } from '../catalog'
import { copy } from '../copy'
import { type Shared, money } from '../types'

export default function Store({ frames }: { frames: Frame[] }) {
    const {
        props: { shop },
    } = usePage<Shared>()
    const featured = frames.find(
        (f) => f.id === shop.featured_model && f.media.some((m) => m.kind === 'model'),
    )
    const [{ filters, page }, setView] = useState(() => readFilters(window.location.search))
    const [chosen, choose] = useRemember<Record<number, number>>({}, 'Store:variants')
    const [quickId, setQuickId] = useState<number | null>(null)
    const quickFrame = quickId === null ? null : frames.find((f) => f.id === quickId)
    const setQuickFrame = useCallback((frame: Frame | null) => setQuickId(frame?.id ?? null), [])
    const [compareIds, setCompareIds] = useRemember<number[]>([], 'Store:compare')
    const [compareOpen, setCompareOpen] = useState(false)
    const { branch } = filters
    const index = useMemo(() => catalogue(frames, shop), [frames, shop])
    const deferred = useDeferredValue(filters)
    const groups = useMemo(() => index.match(deferred), [deferred, index])
    const pages = Math.ceil(groups.size / pageSize)
    const current = Math.max(1, Math.min(page, pages))
    const visible = useMemo(
        () => [...groups].slice((current - 1) * pageSize, current * pageSize),
        [groups, current],
    )
    const select = useCallback(
        (frame: Frame) => choose((prev) => ({ ...prev, [frame.product.id]: frame.id })),
        [choose],
    )
    const pending = useRef<{ filters: Filters; replace: boolean } | null>(null)

    // All searchable fields are present. Client visits keep Back and the next
    // server visit in sync without racing a background GET against a bag write.
    function change(next: Filters, typing = false, number = 1) {
        pending.current = {
            filters: next,
            replace: typing && !!new URLSearchParams(location.search).get('q'),
        }
        setView({ filters: next, page: number })
    }
    // Publish only a committed result set. Intermediate keystrokes need no
    // Inertia history serialization or page-wide context changes.
    useEffect(() => {
        if (pending.current?.filters !== deferred) return
        const replace = pending.current.replace
        pending.current = null
        const url = filterUrl(deferred, current, location.search)
        if (url === location.pathname + location.search) return
        const options = { url, preserveState: true, preserveScroll: true }
        if (replace) router.replace(options)
        else router.push(options)
    }, [deferred, current])
    function move(number: number) {
        change(filters, false, number)
        document.getElementById('collection')?.focus({ preventScroll: true })
        document.getElementById('collection')?.scrollIntoView()
    }
    useEffect(() => {
        const restore = () => {
            pending.current = null
            setView(readFilters(location.search))
        }
        window.addEventListener('popstate', restore)
        if (location.hash === '#collection') {
            document.getElementById('collection')?.scrollIntoView()
            if (new URLSearchParams(location.search).has('search'))
                document.getElementById('frame-search')?.focus({ preventScroll: true })
        }
        return () => window.removeEventListener('popstate', restore)
    }, [])
    const toggleCompare = useCallback(
        (id: number) => {
            setCompareIds((prev) => {
                if (prev.includes(id)) return prev.filter((item) => item !== id)
                if (prev.length >= 3) return [...prev.slice(1), id]
                return [...prev, id]
            })
        },
        [setCompareIds],
    )

    const compareFrames = useMemo(
        () => compareIds.map((id) => frames.find((f) => f.id === id)).filter((f): f is Frame => Boolean(f)),
        [compareIds, frames],
    )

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
                <CollectionControls
                    index={index}
                    filters={filters}
                    count={groups.size}
                    change={change}
                    promotion={shop.promotion}
                    delivery={shop.delivery_enabled}
                    collections={shop.collections}
                />
                {visible.length > 0 ? (
                    <CollectionGrid
                        visible={visible}
                        branch={deferred.branch}
                        compact={!!deferred.q}
                        chosen={chosen}
                        select={select}
                        setQuickFrame={setQuickFrame}
                        toggleCompare={toggleCompare}
                        compareIds={compareIds}
                    />
                ) : (
                    <div className="empty-panel">
                        <h3>{frames.length ? copy.noMatches : copy.noFramesYet}</h3>
                        {frames.length > 0 && (
                            <Button variant="secondary" onClick={() => change(emptyFilters)}>
                                {copy.clearFilters}
                            </Button>
                        )}
                    </div>
                )}
                {pages > 1 && (
                    <nav aria-label="Collection pages" className="line collection-pages">
                        <Button variant="secondary" disabled={current <= 1} onClick={() => move(current - 1)}>
                            Previous
                        </Button>
                        <span aria-live="polite">
                            Page {current} of {pages}
                        </span>
                        <Button
                            variant="secondary"
                            disabled={current >= pages}
                            onClick={() => move(current + 1)}
                        >
                            Next
                        </Button>
                    </nav>
                )}
            </section>

            {compareFrames.length > 0 && (
                <div className="compare-bar" role="region" aria-label={copy.compareBar}>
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
                            <FrameGallery key={quickFrame.id} frame={quickFrame} />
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
                                {!isAccessory(quickFrame) && quickFrame.fit && (
                                    <div>
                                        <dt>Measurements</dt>
                                        <dd className="tabular">{quickFrame.fit} mm</dd>
                                    </div>
                                )}
                            </dl>
                            <div className="quick-view__actions">
                                <VariantOptions
                                    frame={quickFrame}
                                    variants={groups.get(quickFrame.product.id) || [quickFrame]}
                                    branch={branch}
                                    onSelect={(f) => {
                                        select(f)
                                        setQuickFrame(f)
                                    }}
                                />
                                <AddToBag frame={quickFrame} branch={branch} />
                                <Link
                                    href={productHref(quickFrame, branch)}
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
                                                href={productHref(f, branch)}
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
                                            {f.product.silhouette || '—'}
                                        </td>
                                    ))}
                                </tr>
                                <tr>
                                    <th>Material</th>
                                    {compareFrames.map((f) => (
                                        <td key={f.id}>{f.material || '—'}</td>
                                    ))}
                                </tr>
                                <tr>
                                    <th>Fit (mm)</th>
                                    {compareFrames.map((f) => {
                                        const parsed = fitFor(f)
                                        return (
                                            <td key={f.id} className="tabular">
                                                {isAccessory(f) || !f.fit
                                                    ? '—'
                                                    : f.fit + ' (' + parsed.faceWidth + ')'}
                                            </td>
                                        )
                                    })}
                                </tr>
                                <tr>
                                    <th>Availability</th>
                                    {compareFrames.map((f) => (
                                        <td key={f.id}>
                                            {f.stock > 0
                                                ? branch && !f.locations?.some((l) => String(l.id) === branch)
                                                    ? 'Unavailable at this branch'
                                                    : 'In stock'
                                                : copy.soldOut}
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

const CollectionGrid = memo(function CollectionGrid({
    visible,
    branch,
    compact,
    chosen,
    select,
    setQuickFrame,
    toggleCompare,
    compareIds,
}: {
    visible: [number, Frame[]][]
    branch: string
    compact: boolean
    chosen: Record<number, number>
    select: (f: Frame) => void
    setQuickFrame: (f: Frame) => void
    toggleCompare: (id: number) => void
    compareIds: number[]
}) {
    return (
        <div className="editorial-grid">
            {visible.map(([id, variants]) => (
                <ProductCard
                    key={id}
                    variants={variants}
                    branch={branch}
                    compact={compact}
                    selectedId={chosen[id]}
                    onSelect={select}
                    actions={(frame) => (
                        <div className="card-actions">
                            <button
                                type="button"
                                onClick={() => setQuickFrame(frame)}
                                aria-label={copy.quickView + ' ' + frame.name}
                            >
                                <Eye size={16} />
                                {copy.quickView}
                            </button>
                            <button
                                type="button"
                                onClick={() => toggleCompare(frame.id)}
                                aria-pressed={compareIds.includes(frame.id)}
                                aria-label={copy.addToCompare + ' ' + frame.name}
                            >
                                <Columns2 size={16} />
                                {compareIds.includes(frame.id) ? copy.removeFromCompare : copy.addToCompare}
                            </button>
                        </div>
                    )}
                />
            ))}
        </div>
    )
})
