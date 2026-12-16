import { useState, useEffect, useRef, type ReactNode } from 'react'
import { FrameArt } from '../FrameArt'
import type { Asset, Variant } from '../catalog'
import type { Frame } from '../types'
import '../../css/catalog.css'

export function Cover({ frame }: { frame: Frame & { media?: Asset[] } }) {
    const cover = frame.media?.find((asset) => asset.cover)
    return cover ? (
        <img className="catalog-photo" loading="lazy" src={'/catalog-media/' + cover.asset} alt={cover.alt} />
    ) : (
        <FrameArt shape={frame.shape} color={frame.color} sun={frame.sun} />
    )
}

export function ModelView({ url, alt, children }: { url: string; alt: string; children?: ReactNode }) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
    useEffect(() => {
        const node = canvas.current!
        const controller = new AbortController()
        let dispose: (() => void) | undefined
        const load = async () => {
            const { showModel } = await import('../optics/catalogModel')
            if (controller.signal.aborted) return
            dispose = await showModel(node, url, controller.signal)
            if (controller.signal.aborted) dispose()
            else setState('ready')
        }
        load().catch(() => {
            if (!controller.signal.aborted) setState('failed')
        })
        const failed = () => setState('failed')
        node.addEventListener('webglcontextlost', failed)
        return () => {
            controller.abort()
            node.removeEventListener('webglcontextlost', failed)
            dispose?.()
        }
    }, [url])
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

export function FrameGallery({ frame, featured = false }: { frame: Variant; featured?: boolean }) {
    const cover = frame.media.find((m) => m.cover)
    const model = frame.media.find((m) => m.kind === 'model')
    const [selected, setSelected] = useState((featured && model) || cover || frame.media[0])
    const url = '/catalog-media/' + selected.asset
    return (
        <>
            <div className="product-stage">
                {selected.kind === 'model' ? (
                    <ModelView key={url} alt={selected.alt} url={url}>
                        <Cover frame={frame} />
                    </ModelView>
                ) : selected.kind === 'video' ? (
                    <video
                        className="catalog-photo"
                        controls
                        aria-label={selected.alt}
                        preload="metadata"
                        src={url}
                    />
                ) : (
                    <img className="catalog-photo" alt={selected.alt} src={url} />
                )}
            </div>
            {frame.media.length > 1 && (
                <div className="gallery-options" role="group" aria-label="Frame views">
                    {frame.media.map((m) => (
                        <button
                            type="button"
                            key={m.id}
                            aria-pressed={m.id === selected.id}
                            title={m.alt}
                            onClick={() => setSelected(m)}
                        >
                            {m.kind === 'photo' ? (
                                <img alt={m.alt} src={'/catalog-media/' + m.asset} loading="lazy" />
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
