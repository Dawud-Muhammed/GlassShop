import { router, usePage } from '@inertiajs/react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Frame, Shared } from '../types'

interface CartDrawerContextValue {
    open: boolean
    setOpen: (next: boolean) => void
    bagMap: Record<number, number>
    bagCount: number
    busyIds: Record<number, boolean>
    knownFrames: Record<number, Frame>
    registerFrames: (frames: Frame[]) => void
    updateQuantity: (frameId: number, quantity: number, openDrawer?: boolean) => void
}

const CartDrawerContext = createContext<CartDrawerContextValue | null>(null)
const STORAGE_KEY = 'luma_frame_cache_v1'

function loadCachedFrames(): Record<number, Frame> {
    if (typeof window === 'undefined') return {}
    try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY)
        return raw ? (JSON.parse(raw) as Record<number, Frame>) : {}
    } catch {
        return {}
    }
}

export function CartDrawerProvider({ children }: { children: ReactNode }) {
    const page = usePage<Shared>()
    const serverBag = useMemo(() => page.props.bag || {}, [page.props.bag])
    const [open, setOpen] = useState(false)
    const [optimisticBag, setOptimisticBag] = useState<Record<number, number> | null>(null)
    const [busyIds, setBusyIds] = useState<Record<number, boolean>>({})
    const [knownFrames, setKnownFrames] = useState<Record<number, Frame>>(loadCachedFrames)

    // Clear optimistic override whenever fresh server props arrive
    useEffect(() => {
        setOptimisticBag(null)
    }, [serverBag])

    const registerFrames = useCallback((frames: Frame[]) => {
        if (!frames.length) return
        setKnownFrames((prev) => {
            let changed = false
            const next = { ...prev }
            for (const f of frames) {
                const existing = next[f.id]
                if (!existing || existing.stock !== f.stock || existing.price !== f.price || existing.name !== f.name) {
                    next[f.id] = f
                    changed = true
                }
            }
            if (!changed) return prev
            try {
                window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
            } catch {
                // Ignore storage quota issues
            }
            return next
        })
    }, [])

    // Hydrate cache automatically if page props contain frames, frame, or items
    useEffect(() => {
        const props = page.props as unknown as {
            frames?: Frame[]
            frame?: Frame
            items?: { frame: Frame; quantity: number }[]
        }
        const batch: Frame[] = []
        if (Array.isArray(props.frames)) batch.push(...props.frames)
        if (props.frame) batch.push(props.frame)
        if (Array.isArray(props.items)) {
            for (const item of props.items) {
                if (item.frame) batch.push(item.frame)
            }
        }
        if (batch.length) registerFrames(batch)
    }, [page.props, registerFrames])

    // If the drawer opens and any bag frame ID is missing from cache, fetch /bag as Inertia JSON
    useEffect(() => {
        if (!open) return
        const missing = Object.keys(serverBag).some((id) => !knownFrames[Number(id)])
        if (!missing) return
        const version = page.version
        fetch('/bag', {
            headers: {
                'X-Inertia': 'true',
                'X-Requested-With': 'XMLHttpRequest',
                ...(version ? { 'X-Inertia-Version': version } : {}),
            },
        })
            .then((res) => (res.ok ? res.json() : null))
            .then((payload: { props?: { items?: { frame: Frame }[] } } | null) => {
                const items = payload?.props?.items
                if (Array.isArray(items)) {
                    registerFrames(items.map((i) => i.frame))
                }
            })
            .catch(() => {
                // Non-fatal fallback
            })
    }, [open, serverBag, knownFrames, page.version, registerFrames])

    const bagMap = useMemo(() => optimisticBag ?? serverBag, [optimisticBag, serverBag])
    const bagCount = useMemo(
        () => Object.values(bagMap).reduce((sum, qty) => sum + (qty > 0 ? qty : 0), 0),
        [bagMap],
    )

    const updateQuantity = useCallback(
        (frameId: number, quantity: number, openDrawer = false) => {
            const clamped = Math.max(0, Math.min(10, quantity))
            const nextBag = { ...(optimisticBag ?? serverBag) }
            if (clamped === 0) {
                delete nextBag[frameId]
            } else {
                nextBag[frameId] = clamped
            }
            setOptimisticBag(nextBag)
            setBusyIds((prev) => ({ ...prev, [frameId]: true }))
            if (openDrawer) setOpen(true)

            router.put(
                `/bag/${frameId}`,
                { quantity: clamped },
                {
                    preserveScroll: true,
                    preserveState: true,
                    onError: () => {
                        setOptimisticBag(null)
                    },
                    onFinish: () => {
                        setBusyIds((prev) => {
                            const copy = { ...prev }
                            delete copy[frameId]
                            return copy
                        })
                    },
                },
            )
        },
        [optimisticBag, serverBag],
    )

    const value = useMemo(
        () => ({
            open,
            setOpen,
            bagMap,
            bagCount,
            busyIds,
            knownFrames,
            registerFrames,
            updateQuantity,
        }),
        [open, bagMap, bagCount, busyIds, knownFrames, registerFrames, updateQuantity],
    )

    return <CartDrawerContext.Provider value={value}>{children}</CartDrawerContext.Provider>
}

export function useCartDrawer() {
    const ctx = useContext(CartDrawerContext)
    if (!ctx) throw new Error('useCartDrawer must be used inside CartDrawerProvider')
    return ctx
}
