import { router, usePage } from '@inertiajs/react'
import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import type { Shared } from '../types'

type BagChange = {
    openDrawer?: boolean
    price?: number
    fail?: (message: string) => void
    replace?: number
    branch?: string
}

interface CartDrawerContextValue {
    open: boolean
    setOpen: (next: boolean) => void
    bagMap: Record<number, number>
    bagCount: number
    busyIds: Record<number, boolean>
    updateQuantity: (frameId: number, quantity: number, change?: BagChange) => void
}

const CartDrawerContext = createContext<CartDrawerContextValue | null>(null)

export function CartDrawerProvider({ children }: { children: ReactNode }) {
    const {
        component,
        props: { bag: bagMap, bagCount, bagItems },
    } = usePage<Shared>()
    const [open, setOpen] = useState(false)
    const pending = useRef(false)
    const [busyIds, setBusyIds] = useState<Record<number, boolean>>({})
    function updateQuantity(
        frameId: number,
        quantity: number,
        { openDrawer, price, fail, replace, branch }: BagChange = {},
    ) {
        // Use the same server response in the drawer, full bag and card. Never cache a private preview.
        if (pending.current) return
        pending.current = true
        setBusyIds({ [replace || frameId]: true })
        let handled = false
        router.put(
            '/bag/' + frameId,
            {
                quantity,
                replace,
                branch_id: branch || undefined,
                expected_price: price ?? bagItems.find((item) => item.frame.id === frameId)?.frame.price,
            },
            {
                // The server still validates stock and price on every write.
                only:
                    component === 'Store'
                        ? ['bag', 'bagCount', 'bagItems', 'preferredBranch', 'errors', 'success']
                        : [],
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    handled = true
                    if (openDrawer) setOpen(true)
                },
                onError: (errors) => {
                    handled = true
                    if (fail)
                        fail(
                            errors.quantity ||
                                errors.branch_id ||
                                errors.bag ||
                                'Check your bag and try again.',
                        )
                    else if (openDrawer) setOpen(true)
                },
                onFinish: () => {
                    pending.current = false
                    setBusyIds({})
                    if (!handled) fail?.('Update interrupted. Check your bag before retrying.')
                },
            },
        )
    }
    return (
        <CartDrawerContext.Provider value={{ open, setOpen, bagMap, bagCount, busyIds, updateQuantity }}>
            {children}
        </CartDrawerContext.Provider>
    )
}

export function useCartDrawer() {
    const ctx = useContext(CartDrawerContext)
    if (!ctx) throw new Error('useCartDrawer must be used inside CartDrawerProvider')
    return ctx
}
