import { useEffect, useRef, useState } from 'react'
import type { GlassLensProps } from './vendor/glass-lens'

type Lens = typeof import('./renderer').GlassLens
type DataConnection = EventTarget & { saveData?: boolean; effectiveType?: string }
const budgetKey = 'collection:light'
const preferences = [
    '(prefers-reduced-motion: reduce)',
    '(prefers-reduced-transparency: reduce)',
    '(prefers-reduced-data: reduce)',
    '(forced-colors: active)',
    '(prefers-contrast: more)',
].join(', ')

// Vite's stylesheet preload listener can retain the import callback. Give that
// callback module scope so it cannot keep the first detached tab host alive.
function loadRenderer() {
    return import('./renderer')
}

function requestedMode() {
    if (import.meta.env.DEV || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
        const requested = new URLSearchParams(location.search).get('glass')
        if (requested === 'light' || requested === 'enhanced') return requested
    }
    return 'auto'
}

// Storage may be blocked. In that case the decision still holds across Inertia navigation.
let downgraded = false
function budgetMissed() {
    try {
        return downgraded || sessionStorage.getItem(budgetKey) === '1'
    } catch {
        return downgraded
    }
}

function loadLens(host: HTMLElement, setLens: (lens: Lens | null) => void) {
    const root = document.documentElement
    const mode = requestedMode()
    const automatic = mode === 'auto'
    const controller = new AbortController()
    const { signal } = controller
    const connection = (navigator as Navigator & { connection?: DataConnection }).connection
    const preference = matchMedia(preferences)
    const touchPhone = matchMedia('(pointer: coarse) and (max-width: 768px)')

    function fallback(reason: string) {
        if (signal.aborted) return
        if (reason === 'budget') {
            downgraded = true
            try {
                sessionStorage.setItem(budgetKey, '1')
            } catch {
                // Private browsing can disable session storage.
            }
        }
        controller.abort()
        setLens(null)
        root.dataset.glass = 'light'
        root.dataset.glassReason = reason
    }

    function checkPreferences() {
        if (preference.matches || connection?.saveData) fallback('preference')
        else if (
            automatic &&
            (touchPhone.matches || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? ''))
        )
            fallback('constrained')
    }
    async function enhance() {
        if (signal.aborted) return
        root.dataset.glassReason = 'loading'
        const renderer = await loadRenderer().catch(() => null)
        if (signal.aborted) return
        if (!renderer) return fallback('import')
        const ready = await renderer.start(signal, automatic, fallback).catch(() => false)
        if (signal.aborted) return
        if (!ready) return fallback('webgl2')
        setLens(renderer.GlassLens)
    }
    function schedule() {
        if (document.hidden || signal.aborted) return
        document.removeEventListener('visibilitychange', schedule)
        if (typeof requestIdleCallback === 'function') {
            const task = requestIdleCallback(enhance, { timeout: 1200 })
            signal.addEventListener('abort', () => cancelIdleCallback(task), { once: true })
        } else {
            const task = window.setTimeout(enhance, 0)
            signal.addEventListener('abort', () => clearTimeout(task), { once: true })
        }
    }
    function observe() {
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting || signal.aborted) return
                observer.disconnect()
                document.addEventListener('visibilitychange', schedule, { signal })
                schedule()
            },
            { rootMargin: '240px' },
        )
        observer.observe(host)
        signal.addEventListener('abort', () => observer.disconnect(), { once: true })
    }

    root.dataset.glass = 'light'
    root.dataset.glassReason = 'idle'
    if (mode === 'light') fallback('override')
    else if (automatic && budgetMissed()) fallback('budget')
    else if (
        !window.IntersectionObserver ||
        !window.ResizeObserver ||
        !window.WebGL2RenderingContext ||
        !window.CanvasRenderingContext2D?.prototype.roundRect
    )
        fallback('unsupported')
    else {
        checkPreferences()
        if (!signal.aborted) {
            preference.addEventListener('change', checkPreferences, { signal })
            touchPhone.addEventListener('change', checkPreferences, { signal })
            connection?.addEventListener?.('change', checkPreferences, { signal })
            observe()
        }
    }
    return () => {
        controller.abort()
        root.dataset.glass = 'light'
        delete root.dataset.glassReason
    }
}

// This slot alone changes. The radiogroup and its buttons remain mounted and usable.
export function GlassLens(props: GlassLensProps) {
    const marker = useRef<HTMLSpanElement>(null)
    const [Lens, setLens] = useState<Lens | null>(null)
    useEffect(() => {
        const host = marker.current?.parentElement
        if (host) return loadLens(host, (lens) => setLens(() => lens))
    }, [])
    useEffect(() => {
        if (!Lens) return
        document.documentElement.dataset.glass = 'enhanced'
        document.documentElement.dataset.glassReason = 'ready'
    }, [Lens])
    return (
        <>
            {Lens && <Lens {...props} />}
            <span hidden aria-hidden ref={marker} />
        </>
    )
}
