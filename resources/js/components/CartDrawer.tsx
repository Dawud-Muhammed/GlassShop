import { Link, usePage } from '@inertiajs/react'
import { useEffect, useRef } from 'react'
import { ArrowRight, Minus, Plus, ShoppingCart, Trash2, X } from 'lucide-react'
import { FrameArt } from '../FrameArt'
import { useCartDrawer } from '../context/CartDrawerContext'
import { copy } from '../copy'
import { money, type Frame, type Shared } from '../types'
import { Button, Price } from './ui/Primitives'

type BasketProps = {
    entries: { id: number; quantity: number; frame?: Frame }[]
    onFollow?: () => void
}

export function BagLines({ entries, onFollow }: BasketProps) {
    const { busyIds, updateQuantity } = useCartDrawer()
    return (
        <ul className="bag-lines">
            {entries.map(({ id, quantity, frame }) => {
                const busy = Boolean(busyIds[id])
                const name = frame?.name ?? `Frame #${id}`
                const unavailable = frame && (!frame.active || quantity > frame.stock)
                return (
                    <li key={id} className="bag-row" aria-busy={busy}>
                        <div className="bag-thumb">
                            {frame && <FrameArt shape={frame.shape} color={frame.color} sun={frame.sun} />}
                        </div>
                        <div className="bag-desc">
                            {frame?.active ? (
                                <Link
                                    href={`/frames/${frame.id}`}
                                    className="bag-title-link"
                                    onClick={onFollow}
                                >
                                    {name}
                                </Link>
                            ) : (
                                <span className="bag-title-link">{name}</span>
                            )}
                            {frame && (
                                <p className="muted small">
                                    {frame.finish} · {frame.fit} mm
                                </p>
                            )}
                            {unavailable && (
                                <p className="luma-field-err">
                                    {frame.active && frame.stock
                                        ? `Only ${frame.stock} in stock`
                                        : 'Unavailable. Remove to continue.'}
                                </p>
                            )}
                        </div>
                        {frame && <Price amount={money(frame.price * quantity)} className="bag-row__price" />}
                        <div className="bag-controls">
                            <div className="qty-stepper" role="group" aria-label={`Quantity of ${name}`}>
                                <button
                                    type="button"
                                    disabled={busy || quantity <= 1 || !frame?.active || !frame.stock}
                                    aria-label={`Decrease quantity of ${name}`}
                                    onClick={() =>
                                        updateQuantity(id, Math.min(frame?.stock ?? 10, quantity - 1))
                                    }
                                >
                                    <Minus size={15} />
                                </button>
                                <span className="tabular" aria-live="polite">
                                    {quantity}
                                </span>
                                <button
                                    type="button"
                                    disabled={busy || !frame?.active || quantity >= Math.min(frame.stock, 10)}
                                    aria-label={`Increase quantity of ${name}`}
                                    onClick={() => updateQuantity(id, quantity + 1)}
                                >
                                    <Plus size={15} />
                                </button>
                            </div>
                            <button
                                type="button"
                                className="drawer__remove"
                                disabled={busy}
                                aria-label={`${copy.bagRemove} ${name}`}
                                onClick={() => updateQuantity(id, 0)}
                            >
                                <Trash2 size={16} />
                                {copy.bagRemove}
                            </button>
                        </div>
                    </li>
                )
            })}
        </ul>
    )
}

export function BagTotal({ entries, onFollow }: BasketProps) {
    const { auth } = usePage<Shared>().props
    const { busyIds } = useCartDrawer()
    const loading = entries.some(({ frame }) => !frame)
    const invalid = entries.some(({ frame, quantity }) => frame && (!frame.active || quantity > frame.stock))
    const subtotal = entries.reduce((sum, { frame, quantity }) => sum + (frame?.price ?? 0) * quantity, 0)
    const label = auth.user ? copy.bagCheckout : copy.bagSignInCheckout

    return (
        <>
            <div className="line total-row" aria-live="polite">
                <span>{copy.bagFrameTotal}</span>
                <Price amount={loading ? '…' : money(subtotal)} className="summary-total" />
            </div>
            <p className="muted small">{onFollow ? copy.bagVatNote : copy.vatIncluded}</p>
            {auth.user && auth.user.role !== 'customer' ? (
                <p className="small muted">
                    Use a customer account in a separate browser session to place an order.
                </p>
            ) : invalid || loading || Object.keys(busyIds).length > 0 ? (
                <Button full disabled>
                    {label}
                </Button>
            ) : (
                <Link
                    href="/checkout"
                    className="luma-btn luma-btn--primary luma-btn--full"
                    onClick={onFollow}
                >
                    {label}
                    <ArrowRight size={18} />
                </Link>
            )}
        </>
    )
}

export function CartDrawer() {
    const { open, setOpen, bagMap, bagCount, knownFrames } = useCartDrawer()
    const { errors } = usePage<Shared>().props
    const dialogRef = useRef<HTMLDialogElement>(null)
    const close = () => setOpen(false)

    useEffect(() => {
        const dialog = dialogRef.current
        if (!dialog || !open) return
        dialog.showModal()
        return () => dialog.close()
    }, [open])

    const entries = Object.entries(bagMap)
        .map(([id, quantity]) => ({ id: Number(id), quantity, frame: knownFrames[Number(id)] }))
        .filter(({ quantity }) => quantity > 0)

    return (
        <dialog
            ref={dialogRef}
            className="drawer-backdrop"
            aria-labelledby="cart-drawer-title"
            onCancel={close}
            onClick={(event) => {
                if (event.target === dialogRef.current) close()
            }}
        >
            {open && (
                <div className="drawer">
                    <div className="drawer__head">
                        <h2 id="cart-drawer-title">
                            {copy.navBag} <span className="bag-count tabular">{bagCount}</span>
                        </h2>
                        <button
                            type="button"
                            className="luma-icon-btn"
                            aria-label="Close bag"
                            onClick={close}
                        >
                            <X size={22} />
                        </button>
                    </div>
                    {(errors.bag || errors.quantity) && (
                        <div role="alert" className="luma-alert luma-alert--err">
                            {errors.bag || errors.quantity}
                        </div>
                    )}
                    <div className="drawer__body">
                        {entries.length === 0 ? (
                            <div className="drawer__empty">
                                <ShoppingCart size={36} strokeWidth={1.7} />
                                <h3>{copy.bagEmptyTitle}</h3>
                                <p className="muted">{copy.bagEmptyBody}</p>
                                <Link
                                    href="/#collection"
                                    className="luma-btn luma-btn--primary"
                                    onClick={close}
                                >
                                    {copy.bagBrowse} <ArrowRight size={18} />
                                </Link>
                            </div>
                        ) : (
                            <BagLines entries={entries} onFollow={close} />
                        )}
                    </div>
                    {entries.length > 0 && (
                        <div className="drawer__foot">
                            <BagTotal entries={entries} onFollow={close} />
                            <Link href="/bag" className="drawer__view-link under small" onClick={close}>
                                Full bag summary
                            </Link>
                        </div>
                    )}
                </div>
            )}
        </dialog>
    )
}
