import { useState, useEffect, useRef, type ReactNode, type TouchEvent } from 'react'
import { Maximize2 } from 'lucide-react'
import { FrameArt } from '../FrameArt'
import type { Asset, Variant } from '../catalog'
import type { Frame } from '../types'
import { Modal } from './ui/Primitives'
import '../../css/catalog.css'
import '../../css/card.css'

export function photoSources(photo: Asset, sizes: string) {
    const src = '/catalog-media/' + photo.asset
    if (!photo.dimensions) return { src }
    const [width, height] = photo.dimensions
    const smaller = [160, 480, 960].filter((w) => w < width)
    if (!smaller.length) return { src, width, height }
    return {
        src,
        width,
        height,
        srcSet: smaller
            .map((w) => src + '?w=' + w + ' ' + w + 'w')
            .concat(src + ' ' + width + 'w')
            .join(', '),
        sizes,
    }
}

type Visual = Frame & { media?: Asset[]; product?: { category: string | null } }

export const productPhotos = (frame: Visual) =>
    (frame.media || []).filter((m) => m.kind === 'photo').sort((a, b) => Number(b.cover) - Number(a.cover))

export function FrameFallback({ frame, stand = true }: { frame: Visual; stand?: boolean }) {
    if (/^accessor/i.test(frame.product?.category || '')) return <span>Photo unavailable</span>
    return <FrameArt shape={frame.shape} color={frame.color} sun={frame.sun} stand={stand} />
}

export function Cover({
    frame,
    eager = false,
    exclude,
}: {
    eager?: boolean
    frame: Visual
    exclude?: string
}) {
    const [failed, setFailed] = useState<string[]>([])
    const cover = productPhotos(frame).find((m) => m.asset !== exclude && !failed.includes(m.asset))
    return cover ? (
        <img
            key={cover.asset}
            className="catalog-photo"
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            {...photoSources(cover, eager ? '(max-width:840px) 94vw, 58vw' : '160px')}
            alt={cover.alt || frame.name}
            onError={() => setFailed((previous) => [...previous, cover.asset])}
        />
    ) : (
        <FrameFallback frame={frame} stand={eager} />
    )
}

// A vertical scroll or pinch over an image must never change the view.
export function usePhotoSwipe(move: (delta: number) => void) {
    const start = useRef<{ x: number; y: number } | null>(null)
    return {
        onTouchStart(e: TouchEvent) {
            const touch = e.touches[0]
            start.current = e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
        },
        onTouchCancel() {
            start.current = null
        },
        onTouchEnd(e: TouchEvent) {
            if (!start.current) return
            const { x, y } = start.current
            start.current = null
            const dx = e.changedTouches[0].clientX - x
            const dy = e.changedTouches[0].clientY - y
            if (Math.abs(dx) > Math.max(36, Math.abs(dy))) move(dx < 0 ? 1 : -1)
        },
    }
}

type ModelProps = { url: string; alt: string; children?: ReactNode; deferred?: boolean }

export function ModelView(props: ModelProps) {
    return <Model key={props.url} {...props} />
}

function Model({ url, alt, children, deferred }: ModelProps) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
    useEffect(() => {
        const node = canvas.current!
        const controller = new AbortController()
        let dispose: (() => void) | undefined
        const failed = () => {
            controller.abort()
            dispose?.()
            dispose = undefined
            setState('failed')
        }
        const load = async () => {
            try {
                if (!window.WebGL2RenderingContext) return failed()
                const { showModel } = await import('../optics/catalogModel')
                if (controller.signal.aborted) return
                dispose = await showModel(node, url, controller.signal)
                if (controller.signal.aborted) dispose()
                else setState('ready')
            } catch {
                if (!controller.signal.aborted) failed()
            }
        }
        // The configured homepage spotlight may start well below the fold.
        let observer: IntersectionObserver | undefined
        node.addEventListener('webglcontextlost', failed)
        if (deferred && window.IntersectionObserver) {
            observer = new IntersectionObserver(
                (entries) => {
                    if (!entries.some((e) => e.isIntersecting) || controller.signal.aborted) return
                    observer?.disconnect()
                    void load()
                },
                { rootMargin: '240px' },
            )
            observer.observe(node)
        } else void load()
        return () => {
            observer?.disconnect()
            controller.abort()
            node.removeEventListener('webglcontextlost', failed)
            dispose?.()
        }
    }, [url, deferred])
    return (
        <div className="catalog-model">
            {state !== 'ready' && children}
            <canvas
                ref={canvas}
                style={{ visibility: state === 'ready' ? 'visible' : 'hidden' }}
                tabIndex={0}
                aria-label={alt + ' · Drag or use arrows to rotate. Home resets the view.'}
            />
            {state !== 'ready' && (
                <small role="status">
                    {state === 'loading' ? 'Loading 3D view…' : '3D view unavailable'}
                </small>
            )}
        </div>
    )
}

type GalleryProps = { frame: Variant & Visual; featured?: boolean }

export function FrameGallery(props: GalleryProps) {
    return <Gallery key={props.frame.id} {...props} />
}

function Gallery({ frame, featured = false }: GalleryProps) {
    const cover = frame.media.find((m) => m.cover && m.kind === 'photo')
    const model = frame.media.find((m) => m.kind === 'model')
    const [asset, setAsset] = useState<string>()
    const selected =
        frame.media.find((m) => m.asset === asset) || (featured && model) || cover || frame.media[0]
    const [failed, setFailed] = useState(false)
    const [expanded, setExpanded] = useState(false)
    const [saveData] = useState(() => {
        if (typeof window === 'undefined') return false
        const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
        return !!connection?.saveData || window.matchMedia('(prefers-reduced-data: reduce)').matches
    })
    function choose(m: Asset) {
        setAsset(m.asset)
        setFailed(false)
    }
    function move(delta: number) {
        if (frame.media.length > 1) {
            choose(
                frame.media[
                    (frame.media.indexOf(selected) + frame.media.length + delta) % frame.media.length
                ],
            )
        }
    }
    const swipe = usePhotoSwipe(move)
    if (!selected) {
        return (
            <div className="product-stage" role="img" aria-label={frame.name + ' · ' + frame.finish}>
                <FrameFallback frame={frame} />
            </div>
        )
    }
    const url = '/catalog-media/' + selected.asset
    const alt = selected.alt || frame.name
    return (
        <>
            <div
                className="product-stage"
                tabIndex={frame.media.length > 1 ? 0 : undefined}
                role="group"
                aria-label={'Product view · ' + alt}
                onKeyDown={(e) => {
                    if (e.target !== e.currentTarget || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
                    e.preventDefault()
                    move(e.key === 'ArrowRight' ? 1 : -1)
                }}
                {...(selected.kind === 'photo' && swipe)}
            >
                {failed ? (
                    <Cover frame={frame} eager exclude={selected.asset} />
                ) : selected.kind === 'model' && saveData && !asset ? (
                    <>
                        <Cover frame={frame} eager />
                        <button className="load-model" type="button" onClick={() => choose(selected)}>
                            Load 3D view
                        </button>
                    </>
                ) : selected.kind === 'model' ? (
                    <ModelView alt={alt} url={url} deferred={featured}>
                        <Cover frame={frame} eager />
                    </ModelView>
                ) : selected.kind === 'video' ? (
                    <video
                        key={url}
                        className="catalog-photo"
                        controls
                        aria-label={alt}
                        onError={() => setFailed(true)}
                        preload={saveData ? 'none' : 'metadata'}
                        src={url}
                    />
                ) : (
                    <>
                        <img
                            key={url}
                            className="catalog-photo"
                            alt={alt}
                            {...photoSources(selected, '(max-width:840px) 94vw, 58vw')}
                            onError={() => setFailed(true)}
                        />
                        <button
                            type="button"
                            className="enlarge-photo"
                            aria-label="Enlarge photo"
                            aria-haspopup="dialog"
                            onClick={() => setExpanded(true)}
                        >
                            <Maximize2 size={20} aria-hidden />
                        </button>
                    </>
                )}
            </div>
            {expanded && (
                <Modal wide title={alt} onClose={() => setExpanded(false)}>
                    <img
                        className="expanded-photo"
                        src={url}
                        alt={alt}
                        onError={() => {
                            setExpanded(false)
                            setFailed(true)
                        }}
                    />
                </Modal>
            )}
            {failed && (
                <button type="button" className="under" onClick={() => setFailed(false)}>
                    Unable to load this view. Retry
                </button>
            )}
            {frame.media.length > 1 && (
                <div className="gallery-options" role="group" aria-label="Frame views">
                    {frame.media.map((m) => (
                        <button
                            type="button"
                            key={m.id}
                            aria-pressed={m.id === selected.id}
                            title={m.alt}
                            onClick={() => choose(m)}
                        >
                            {m.kind === 'photo' ? (
                                <img
                                    alt={m.alt}
                                    src={'/catalog-media/' + m.asset + '?w=160'}
                                    loading="lazy"
                                    decoding="async"
                                    onError={(e) => {
                                        e.currentTarget.hidden = true
                                    }}
                                />
                            ) : m.kind === 'model' ? (
                                '3D'
                            ) : (
                                'Video'
                            )}
                            {m.kind === 'photo' && m.view[0].toUpperCase() + m.view.slice(1)}
                        </button>
                    ))}
                </div>
            )}
            {selected.kind === 'model' && (
                <p className="muted small view-hint">Drag or use arrow keys to orbit. Press Home to reset.</p>
            )}
        </>
    )
}
