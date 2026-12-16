import { ShopHead as Head } from '../components/ShopHead'
import { Link } from '@inertiajs/react'
import { useState } from 'react'
import { ArrowLeft, Box, Glasses, Rotate3D, RotateCcw, ShoppingCart, Ruler, ScanFace } from 'lucide-react'
import { Badge, Button, Price } from '../components/ui/Primitives'
import { useCartDrawer } from '../context/CartDrawerContext'
import { FrameArt } from '../FrameArt'
import { copy } from '../copy'
import { OpticalScene } from '../optics/OpticalScene'
import { money, type Shape } from '../types'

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
    variants: Pick<Frame, 'id' | 'sku' | 'finish' | 'size' | 'fit' | 'color'>[]
    preview: boolean
    labels: Record<string, string>
}
export default function Product(props: Props) {
    return <ProductDetails key={props.frame.id} {...props} />
}
function ProductDetails({ frame: f, variants, preview, labels, finishes }: Props) {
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
            Object.entries(product.specifications).map(([key, value]) => [labels[key], value]),
        ),
    }).filter(([, value]) => Boolean(value))
    const { bagMap, busyIds, updateQuantity } = useCartDrawer()
    const [webglOk, setWebglOk] = useState(true)
    const [view3d, setView3d] = useState(() =>
        typeof window !== 'undefined' ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches : true,
    )
    const [previewColor, setPreviewColor] = useState(f.color)
    const [previewSun, setPreviewSun] = useState(f.sun)

    const count = bagMap[f.id] || 0
    const busy = Boolean(busyIds[f.id])
    const maxAllowed = Math.min(f.stock, 10)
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

    function reserve() {
        updateQuantity(f.id, count + 1, true)
    }

    return (
        <section className="wrap product-page">
            <Head title={f.name} />
            <Link href={preview ? '/admin/catalog?edit=' + product.id : '/#collection'} className="back-link">
                <ArrowLeft size={17} /> {preview ? 'Preview · Back to editor' : copy.allFrames}
            </Link>

            <div className="product-layout">
                <div className="product-media">
                    {f.media.length > 0 ? (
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
                                {f.sku} · {f.sun ? copy.kindSun : copy.kindOptical} · {product.silhouette}
                            </span>
                            {f.stock === undefined ? null : f.stock === 0 ? (
                                <Badge tone="err">{copy.soldOut}</Badge>
                            ) : f.stock <= 3 ? (
                                <Badge tone="warn">{f.stock} left in store</Badge>
                            ) : (
                                <Badge tone="ok">{f.stock} available</Badge>
                            )}
                        </div>

                        <h1>{f.name}</h1>
                        <div>
                            <Price amount={money(f.price)} className="product-price" />
                            {f.discount_price && (
                                <del className="catalog-old-price">{money(f.selling_price)}</del>
                            )}
                        </div>
                        {variants.length > 1 && (
                            <div className="gallery-options" aria-label="Choose a variant">
                                {variants.map((v) => (
                                    <Link
                                        key={v.id}
                                        aria-current={v.id === f.id ? 'page' : undefined}
                                        href={
                                            preview
                                                ? '/admin/catalog/preview/' + v.id
                                                : '/products/' +
                                                  product.slug +
                                                  '?sku=' +
                                                  encodeURIComponent(v.sku)
                                        }
                                    >
                                        <span className="swatch" style={{ background: v.color }} />
                                        {v.finish} · {v.size || v.fit + ' mm'}
                                    </Link>
                                ))}
                            </div>
                        )}
                        <p className="measure product-desc">{f.description}</p>

                        {!f.media.length && (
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
                                <Button
                                    full
                                    onClick={reserve}
                                    disabled={busy || !f.stock || count >= maxAllowed}
                                >
                                    <ShoppingCart size={17} />
                                    {!f.stock
                                        ? copy.soldOut
                                        : count >= maxAllowed
                                          ? copy.bagLimitReached
                                          : count > 0
                                            ? copy.addAnotherPair
                                            : copy.reserveForPickup}
                                </Button>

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
                            <div>
                                <dt>Size</dt>
                                <dd className="tabular">
                                    {f.size} {f.fit} mm
                                </dd>
                            </div>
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
            <div className="product-guides">
                {/* Fit & Size Table */}
                <div className="product-details-section">
                    <h2>
                        <Ruler /> Fit &amp; measurements
                    </h2>
                    <table className="fit-table">
                        <tbody>
                            <tr>
                                <th>{copy.fitLens}</th>
                                <td className="tabular">{fit.lens} mm</td>
                            </tr>
                            <tr>
                                <th>{copy.fitBridge}</th>
                                <td className="tabular">{fit.bridge} mm</td>
                            </tr>
                            <tr>
                                <th>{copy.fitTemple}</th>
                                <td className="tabular">{fit.temple} mm</td>
                            </tr>
                            <tr>
                                <th>{f.frame_width ? 'Frame width' : 'Estimated frame width'}</th>
                                <td className="tabular">
                                    {f.frame_width || fit.totalWidth} mm ({fit.faceWidth})
                                </td>
                            </tr>
                            {f.lens_height && (
                                <tr>
                                    <th>Lens height</th>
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
        </section>
    )
}
