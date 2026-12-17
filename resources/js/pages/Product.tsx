import { Breadcrumbs, ShopHead as Head } from '../components/ShopHead'
import { Link, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { ArrowLeft, Box, Glasses, Rotate3D, RotateCcw, Ruler, ScanFace } from 'lucide-react'
import { Badge, Price } from '../components/ui/Primitives'
import { useCartDrawer } from '../context/CartDrawerContext'
import { FrameArt } from '../FrameArt'
import { copy } from '../copy'
import { OpticalScene } from '../optics/OpticalScene'
import { money, type Shape, type Shared } from '../types'

import { SaveFrame, AddToBag, SizeGuide, isAccessory, productHref } from '../components/ProductCard'
import { FrameGallery } from '../components/FrameGallery'
import type { Listing as Frame } from '../catalog'

import { fitFor } from '../catalog'

const FACE_GUIDE: Record<Shape, { bestFor: string; bridgeNote: string; profileNote: string }> = {
    square: {
        bestFor: 'Round, oval, and softer jawlines',
        bridgeNote: 'Check that the bridge sits evenly and stays in place.',
        profileNote: 'Defined corners add architectural structure to softer contours.',
    },
    round: {
        bestFor: 'Square, angular, and heart-shaped faces',
        bridgeNote: 'Look for even contact on both sides of the bridge.',
        profileNote: 'Continuous curved rims soften prominent cheekbones and angles.',
    },
    'cat-eye': {
        bestFor: 'Oval, diamond, and square faces',
        bridgeNote: 'Check that the bottom rim clears your cheeks when you smile.',
        profileNote: 'Upswept outer lugs draw focus upward along the brow.',
    },
    aviator: {
        bestFor: 'Oval, square, and triangular faces',
        bridgeNote: 'Check the upper bridge leaves room below your brow.',
        profileNote: 'Tapered teardrop rims give broader coverage.',
    },
}

type Props = {
    frame: Frame
    finishes: { label: string; color: string }[]
    variants: (Pick<Frame, 'id' | 'sku' | 'finish' | 'size' | 'fit' | 'color' | 'locations'> & {
        stock?: number
    })[]
    preview: boolean
    labels: Record<string, string>
}
export default function Product(props: Props) {
    return <ProductDetails key={props.frame.id} {...props} />
}
function ProductDetails({ frame: f, variants, preview, labels, finishes }: Props) {
    const {
        props: { shop },
        url,
    } = usePage<Shared>()
    const requested = new URL(url, location.origin).searchParams.get('branch')
    const branch = preview
        ? undefined
        : variants.flatMap((v) => v.locations || []).find((b) => String(b.id) === requested)
    const branchId = branch ? String(branch.id) : undefined
    const accessory = isAccessory(f)
    const [mobile, setMobile] = useState(false)
    const product = f.product
    const specs = Object.entries({
        Brand: product.brand,
        Manufacturer: product.manufacturer,
        Category: product.category,
        Collection: product.collection,
        Color: f.color_name,
        Fit: f.fit_note,
        'Lens type': f.lens_type,
        'Lens color': f.lens_color,
        'Prescription compatible': product.prescription === null ? null : product.prescription ? 'Yes' : 'No',
        Warranty: product.warranty,
        'UV protection': product.uv,
        ...Object.fromEntries(
            Object.entries(product.specifications ?? {}).map(([key, value]) => [labels[key], value]),
        ),
    }).filter(([, value]) => Boolean(value))
    const { bagMap } = useCartDrawer()
    const [webglOk, setWebglOk] = useState(true)
    // Keep the matching artwork on the critical path. Load the optional viewer on demand.
    const [view3d, setView3d] = useState(false)
    const [previewColor, setPreviewColor] = useState(f.color)
    const [previewSun, setPreviewSun] = useState(f.sun)

    const count = bagMap[f.id] || 0
    const fit = fitFor(f)
    const guide = FACE_GUIDE[f.shape]

    const swatches = [
        { label: `${f.finish} (listed finish)`, color: f.color, isNative: true },
        ...finishes
            .filter(
                (s, i) =>
                    s.color.toLowerCase() !== f.color.toLowerCase() &&
                    finishes.findIndex((item) => item.color === s.color) === i,
            )
            .map((s) => ({
                ...s,
                isNative: false,
            })),
    ]

    return (
        <section className={'wrap product-page' + (mobile ? ' mobile-preview' : '')}>
            <Head title={f.name} />
            <Breadcrumbs />
            {preview && (
                <button
                    type="button"
                    aria-pressed={mobile}
                    className="btn secondary"
                    onClick={() => setMobile(!mobile)}
                >
                    {mobile ? 'Desktop preview' : 'Mobile preview'}
                </button>
            )}
            <Link href={preview ? '/admin/catalog?edit=' + product.id : '/#collection'} className="back-link">
                <ArrowLeft size={17} /> {preview ? 'Preview · Back to editor' : copy.allFrames}
            </Link>

            <div className="product-layout">
                <div className="product-media">
                    {accessory && !f.media.length ? (
                        <div className="product-stage">Photo unavailable</div>
                    ) : f.media.length > 0 ? (
                        <FrameGallery frame={f} />
                    ) : (
                        <>
                            <div className="product-stage">
                                {view3d && webglOk ? (
                                    <OpticalScene
                                        shape={f.shape}
                                        color={previewColor}
                                        sun={previewSun}
                                        mode="viewer"
                                        onRendererChange={(r) => {
                                            if (r === 'fallback') setWebglOk(false)
                                        }}
                                    />
                                ) : (
                                    <div className="product-stage__svg">
                                        <FrameArt shape={f.shape} color={previewColor} sun={previewSun} />
                                    </div>
                                )}

                                {webglOk && (
                                    <div className="view-switch" role="group" aria-label="View mode">
                                        <button
                                            type="button"
                                            aria-pressed={!view3d}
                                            onClick={() => setView3d(false)}
                                        >
                                            <Glasses size={16} />
                                            <span>{copy.viewFront}</span>
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={view3d}
                                            onClick={() => setView3d(true)}
                                        >
                                            <Box size={16} />
                                            <span>{copy.view3D}</span>
                                        </button>
                                    </div>
                                )}
                            </div>

                            {view3d && webglOk && (
                                <p className="muted small row view-hint">
                                    <Rotate3D size={16} />
                                    <span>{copy.viewHint}</span>
                                </p>
                            )}
                        </>
                    )}
                </div>

                <aside className="product-panel">
                    <div className="product-content">
                        <div className="line">
                            <span className="eyebrow">
                                {f.sku} · {product.category}
                                {!accessory && ' · ' + product.silhouette}
                            </span>
                            {f.stock === undefined ? null : f.stock === 0 ? (
                                <Badge tone="err">{copy.soldOut}</Badge>
                            ) : branch ? (
                                f.locations?.some((l) => l.id === branch.id) ? (
                                    <Badge tone="ok">Available at {branch.name}</Badge>
                                ) : (
                                    <Badge tone="warn">Unavailable at {branch.name}</Badge>
                                )
                            ) : f.stock <= 3 ? (
                                <Badge tone="warn">{f.stock} left in store</Badge>
                            ) : (
                                <Badge tone="ok">{f.stock} available</Badge>
                            )}
                        </div>

                        <div className="line">
                            <h1>{f.name}</h1>
                            {!preview && <SaveFrame frame={f} />}
                        </div>
                        {branch && (
                            <div className="small row">
                                Selected branch · {branch.name}{' '}
                                <Link className="under" preserveScroll href={productHref(f)}>
                                    Show all branches
                                </Link>
                            </div>
                        )}
                        {f.locations?.length ? (
                            <p className="small muted">
                                Available at {f.locations.map((b) => b.name).join(', ')}
                            </p>
                        ) : null}
                        <div>
                            <Price amount={money(f.price)} className="product-price" />
                            {f.discount_price && (
                                <del className="catalog-old-price">{money(f.selling_price)}</del>
                            )}
                        </div>
                        {variants.length > 1 && (
                            <div className="gallery-options" aria-label="Choose a variant">
                                {variants.map((v) => {
                                    const reason = preview
                                        ? ''
                                        : !v.stock
                                          ? copy.soldOut
                                          : branch && !v.locations?.some((l) => l.id === branch.id)
                                            ? 'Unavailable at this branch'
                                            : ''
                                    return (
                                        <Link
                                            key={v.id}
                                            aria-current={v.id === f.id ? 'page' : undefined}
                                            preserveScroll
                                            href={
                                                preview
                                                    ? '/admin/catalog/preview/' + v.id
                                                    : productHref({ ...f, sku: v.sku }, branchId)
                                            }
                                        >
                                            <span className="swatch" style={{ background: v.color }} />
                                            {reason && 'View '}
                                            {v.finish} · {v.size || (v.fit ? v.fit + ' mm' : v.sku)}
                                            {reason && ` · ${reason}`}
                                        </Link>
                                    )
                                })}
                            </div>
                        )}
                        <p className="measure product-desc">{f.description}</p>

                        {!accessory && !f.media.length && (
                            <>
                                <div className="variant-block">
                                    <div className="line">
                                        <span className="small">
                                            <strong>Preview finish</strong>{' '}
                                            {swatches.find(
                                                (s) => s.color.toLowerCase() === previewColor.toLowerCase(),
                                            )?.label || f.finish}
                                        </span>
                                        {(previewColor !== f.color || previewSun !== f.sun) && (
                                            <button
                                                type="button"
                                                className="variant-reset"
                                                onClick={() => {
                                                    setPreviewColor(f.color)
                                                    setPreviewSun(f.sun)
                                                }}
                                            >
                                                <RotateCcw size={13} /> Reset to {f.finish}
                                            </button>
                                        )}
                                    </div>
                                    <div className="swatch-row" role="group" aria-label="Finish preview">
                                        {swatches.map((s) => {
                                            const active =
                                                previewColor.toLowerCase() === s.color.toLowerCase()
                                            return (
                                                <button
                                                    key={s.color}
                                                    type="button"
                                                    aria-pressed={active}
                                                    title={s.label}
                                                    aria-label={s.label}
                                                    className={`swatch-btn ${active ? 'is-active' : ''}`}
                                                    onClick={() => setPreviewColor(s.color)}
                                                >
                                                    <span
                                                        className="swatch-btn__dot"
                                                        style={{ background: s.color }}
                                                    />
                                                    <span className="sr">
                                                        {s.isNative ? f.finish : s.label}
                                                    </span>
                                                </button>
                                            )
                                        })}
                                    </div>

                                    <div className="lens-preview-toggle">
                                        <span className="small muted">Lens preview</span>
                                        <button
                                            type="button"
                                            aria-pressed={!previewSun}
                                            onClick={() => setPreviewSun(false)}
                                        >
                                            Clear optical
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={previewSun}
                                            onClick={() => setPreviewSun(true)}
                                        >
                                            Sun tint
                                        </button>
                                    </div>
                                </div>

                                {(previewColor !== f.color || previewSun !== f.sun) && (
                                    <p className="preview-notice" role="status">
                                        Preview only. Your reservation includes {f.finish} with{' '}
                                        {f.sun ? 'sun' : 'clear'} lenses.
                                    </p>
                                )}
                            </>
                        )}
                        {!preview && (
                            <>
                                <AddToBag frame={f} branch={branchId} />

                                {count > 0 && (
                                    <div role="status" className="line bag-note">
                                        <strong className="tabular">
                                            {count} {copy.inBag}
                                        </strong>
                                        <Link href="/bag" className="under">
                                            {copy.viewBag}
                                        </Link>
                                    </div>
                                )}

                                <p className="muted small">{copy.payAtPickupNote}</p>
                            </>
                        )}
                        <dl className="specs-list">
                            <div>
                                <dt>Material</dt>
                                <dd>{f.material}</dd>
                            </div>
                            <div>
                                <dt>Listed finish</dt>
                                <dd className="row">
                                    <span className="swatch" style={{ background: f.color }} />
                                    {f.finish}
                                </dd>
                            </div>
                            {!accessory && (
                                <div>
                                    <dt>Size</dt>
                                    <dd className="tabular">
                                        {f.size} {f.fit && f.fit + ' mm'}
                                        <SizeGuide frame={f} />
                                    </dd>
                                </div>
                            )}
                            {specs.map(([label, value]) => (
                                <div key={label}>
                                    <dt>{label}</dt>
                                    <dd>{value}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </aside>
            </div>
            {!accessory && (
                <div className="product-guides">
                    {/* Fit & Size Table */}
                    <div className="product-details-section">
                        <h2>
                            <Ruler /> Fit &amp; measurements
                        </h2>
                        <table className="fit-table">
                            <tbody>
                                <tr>
                                    <th>{shop.dimensions.lens_width}</th>
                                    <td className="tabular">
                                        {f.lens_width ? f.lens_width + ' mm' : 'Unspecified'}
                                    </td>
                                </tr>
                                <tr>
                                    <th>{shop.dimensions.bridge_width}</th>
                                    <td className="tabular">
                                        {f.bridge_width ? f.bridge_width + ' mm' : 'Unspecified'}
                                    </td>
                                </tr>
                                <tr>
                                    <th>{shop.dimensions.temple_length}</th>
                                    <td className="tabular">
                                        {f.temple_length ? f.temple_length + ' mm' : 'Unspecified'}
                                    </td>
                                </tr>
                                <tr>
                                    <th>{shop.dimensions.frame_width}</th>
                                    <td className="tabular">
                                        {f.frame_width
                                            ? f.frame_width + ' mm (' + fit.faceWidth + ')'
                                            : 'Unspecified'}
                                    </td>
                                </tr>
                                {f.lens_height && (
                                    <tr>
                                        <th>{shop.dimensions.lens_height}</th>
                                        <td className="tabular">{f.lens_height} mm</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {product.silhouette === f.shape && (
                        <div className="product-details-section">
                            <h2>
                                <ScanFace /> {copy.faceShapeGuide}
                            </h2>
                            <dl className="specs-list">
                                <div>
                                    <dt>Recommended faces</dt>
                                    <dd>{guide.bestFor}</dd>
                                </div>
                                <div>
                                    <dt>Bridge &amp; pads</dt>
                                    <dd>{guide.bridgeNote}</dd>
                                </div>
                                <div>
                                    <dt>Proportion</dt>
                                    <dd>{guide.profileNote}</dd>
                                </div>
                            </dl>
                        </div>
                    )}
                </div>
            )}
        </section>
    )
}
