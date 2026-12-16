import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Shape as Silhouette } from '../types'
import { FallbackSvgRig, type FallbackSvgHandle } from './FallbackSvgRig'
import { type HeroRigPose, pose } from './heroPose'
import type { createStudio, HotspotCoord, StudioMode } from './studio'

type StudioInstance = NonNullable<ReturnType<typeof createStudio>>

export interface OpticalSceneHandle {
    applyPose: (p: HeroRigPose) => void
    setParallax: (nx: number, ny: number) => void
    resetView: () => void
}

interface OpticalSceneProps {
    shape: Silhouette
    color: string
    sun: boolean
    mode: StudioMode
    mobile?: boolean
    forceFallback?: boolean
    initialProgress?: number
    onRendererChange?: (renderer: 'webgl' | 'fallback') => void
    onLoaded?: () => void
    onMetrics?: (metrics: { fps: number; dpr: number }) => void
    onHotspots?: (coords: HotspotCoord[], pose: HeroRigPose) => void
}

export const OpticalScene = forwardRef<OpticalSceneHandle, OpticalSceneProps>(function OpticalScene(
    {
        shape,
        color,
        sun,
        mode,
        mobile = false,
        forceFallback = false,
        initialProgress = 0,
        onRendererChange,
        onLoaded,
        onMetrics,
        onHotspots,
    },
    ref,
) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const studioRef = useRef<StudioInstance | null>(null)
    const fallbackRef = useRef<FallbackSvgHandle>(null)
    const latestPose = useRef<HeroRigPose>(pose(initialProgress, { mobile }))
    const [status, setStatus] = useState<'poster' | 'webgl' | 'fallback'>(forceFallback ? 'fallback' : 'poster')

    const callbacksRef = useRef({ onRendererChange, onLoaded, onMetrics, onHotspots })
    callbacksRef.current = { onRendererChange, onLoaded, onMetrics, onHotspots }

    useImperativeHandle(
        ref,
        () => ({
            applyPose(nextPose: HeroRigPose) {
                latestPose.current = nextPose
                if (studioRef.current) {
                    studioRef.current.setPose(nextPose)
                } else {
                    fallbackRef.current?.applyPose(nextPose)
                }
            },
            setParallax(nx: number, ny: number) {
                studioRef.current?.setParallax(nx, ny)
            },
            resetView() {
                studioRef.current?.resetView()
            },
        }),
        [],
    )

    // Sync shape / color / sun / mobile updates without recreating renderer
    useEffect(() => {
        studioRef.current?.updateConfig({ shape, color, sun, mobile })
    }, [shape, color, sun, mobile])

    useEffect(() => {
        if (forceFallback) {
            setStatus('fallback')
            callbacksRef.current.onRendererChange?.('fallback')
            callbacksRef.current.onLoaded?.()
            return
        }

        const canvas = canvasRef.current
        if (!canvas || !window.ResizeObserver) {
            setStatus('fallback')
            callbacksRef.current.onRendererChange?.('fallback')
            callbacksRef.current.onLoaded?.()
            return
        }

        let cancelled = false
        let rafBoot = 0

        const triggerFallback = () => {
            if (cancelled) return
            studioRef.current?.dispose()
            studioRef.current = null
            setStatus('fallback')
            callbacksRef.current.onRendererChange?.('fallback')
            callbacksRef.current.onLoaded?.()
            fallbackRef.current?.applyPose(latestPose.current)
        }

        // Lazy-load Three.js studio after first paint so poster <img> serves as LCP
        rafBoot = requestAnimationFrame(() => {
            if (cancelled) return
            import('./studio')
                .then(({ createStudio }) => {
                    if (cancelled) return
                    const instance = createStudio(canvas, {
                        shape,
                        color,
                        sun,
                        mode,
                        mobile,
                        onRendered: () => {
                            if (cancelled) return
                            setStatus('webgl')
                            callbacksRef.current.onRendererChange?.('webgl')
                            callbacksRef.current.onLoaded?.()
                        },
                        onError: triggerFallback,
                        onMetrics: (m) => callbacksRef.current.onMetrics?.(m),
                        onHotspots: (c, p) => callbacksRef.current.onHotspots?.(c, p),
                    })
                    if (!instance) return
                    studioRef.current = instance
                    instance.setPose(latestPose.current)
                })
                .catch(triggerFallback)
        })

        return () => {
            cancelled = true
            cancelAnimationFrame(rafBoot)
            studioRef.current?.dispose()
            studioRef.current = null
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, forceFallback])

    const isViewer = mode === 'viewer'

    return (
        <div
            className="optical-scene"
            style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: isViewer ? 'auto' : 'none',
            }}
        >
            {status === 'poster' && mode === 'hero' && (
                <img
                    src="/hero-poster.svg"
                    alt="Deep Ink Navy acetate glasses"
                    fetchPriority="high"
                    className="optical-scene__poster"
                    style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                    }}
                />
            )}

            {status === 'fallback' && (
                <div style={{ position: 'absolute', inset: 0 }} role="img" aria-label={`${shape} eyewear assembly`}>
                    <FallbackSvgRig
                        ref={fallbackRef}
                        initialProgress={latestPose.current.progress}
                        frameColor={mode === 'hero' ? '#0B1B2B' : color}
                        sun={sun}
                    />
                </div>
            )}

            <canvas
                ref={canvasRef}
                tabIndex={isViewer && status === 'webgl' ? 0 : -1}
                role={isViewer ? 'group' : 'img'}
                aria-hidden={status !== 'webgl'}
                aria-label={
                    isViewer
                        ? 'Interactive 3D frame. Drag or use arrow keys to rotate. Press Home to reset.'
                        : 'Oversized Deep Ink Navy acetate glasses with Lens Brass hardware'
                }
                style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    opacity: status === 'webgl' ? 1 : 0,
                    transition: 'opacity var(--dur-base) var(--ease-out)',
                    cursor: isViewer ? 'grab' : undefined,
                    touchAction: isViewer ? 'pan-y pinch-zoom' : undefined,
                }}
            />
        </div>
    )
})
