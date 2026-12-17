import { Link, usePage } from '@inertiajs/react'
import { useLayoutEffect, useRef } from 'react'
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { Cover } from './FrameGallery'
import { useCartDrawer } from '../context/CartDrawerContext'
import { copy } from '../copy'
import { money, type Frame, type Shared, type BagItem } from '../types'
import { Button, Price } from './ui/Primitives'

type BasketProps = {
    entries: { id: number; quantity: number; frame?: Frame; variants?: BagItem['variants'] }[]
    onFollow?: () => void
}

export function BagLines({ entries, onFollow }: BasketProps) {
    const { busyIds, updateQuantity } = useCartDrawer()
    const pending = Object.values(busyIds).some(Boolean)
    return (
        <ul className="bag-lines">
            {entries.map(({ id, quantity, frame, variants }) => {
                const busy = Boolean(busyIds[id])
                const name = frame?.name ?? `Frame #${id}`
                const unavailable = frame && (!frame.active || quantity > frame.stock)
                const alternatives = variants?.filter((v) => v.id !== id)
                return (
                    <li key={id} className="bag-row" aria-busy={busy}>
                        <div className="bag-thumb">{frame?.active && <Cover frame={frame} />}</div>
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
                                    {frame.finish}
                                    {frame.fit ? ' · ' + frame.fit + ' mm' : ''}
                                </p>
                            )}
                            {variants && !!alternatives?.length && (
                                <select
                                    aria-label={'Variant of ' + name}
                                    disabled={pending}
                                    value={id}
                                    onChange={(e) => {
                                        const v = variants.find((item) => item.id === Number(e.target.value))
                                        if (v) updateQuantity(v.id, quantity, { price: v.price, replace: id })
                                    }}
                                >
                                    {!frame?.active && <option value={id}>Choose a replacement</option>}
                                    {variants.map((v) => (
                                        <option key={v.id} value={v.id} disabled={v.stock < quantity}>
                                            {v.sku} · {v.finish} {v.size || v.fit} · {money(v.price)}
                                            {v.stock < quantity ? ' (insufficient stock)' : ''}
                                        </option>
                                    ))}
                                </select>
                            )}
                            {unavailable && (
                                <p className="luma-field-err">
                                    {frame.active && frame.stock
                                        ? `Only ${frame.stock} in stock`
                                        : alternatives?.some((v) => v.stock >= quantity)
                                          ? 'Choose a replacement or remove this item.'
                                          : 'Unavailable. Remove to continue.'}
                                </p>
                            )}
                        </div>
                        {frame && <Price amount={money(frame.price * quantity)} className="bag-row__price" />}
                        <div className="bag-controls">
                            <div className="qty-stepper" role="group" aria-label={`Quantity of ${name}`}>
                                <button
                                    type="button"
                                    disabled={pending || quantity <= 1 || !frame?.active || !frame.stock}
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
                                    disabled={
                                        pending || !frame?.active || quantity >= Math.min(frame.stock, 10)
                                    }
                                    aria-label={`Increase quantity of ${name}`}
                                    onClick={() => updateQuantity(id, quantity + 1)}
                                >
                                    <Plus size={15} />
                                </button>
                            </div>
                            <button
                                type="button"
                                className="drawer__remove"
                                disabled={pending}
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
    const { open, setOpen, bagCount } = useCartDrawer()
    const { errors, bagItems } = usePage<Shared>().props
    const dialogRef = useRef<HTMLDialogElement>(null)
    const close = () => setOpen(false)

    useLayoutEffect(() => {
        const dialog = dialogRef.current
        if (!dialog || !open) return
        dialog.showModal()
        return () => dialog.close()
    }, [open])

    const entries = bagItems.map((item) => ({ ...item, id: item.frame.id }))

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
                                <ShoppingBag size={36} strokeWidth={1.7} />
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
