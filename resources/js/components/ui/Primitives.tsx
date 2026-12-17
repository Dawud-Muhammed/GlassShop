import { useLayoutEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    full?: boolean
}

export function Button({
    variant = 'primary',
    full = false,
    className = '',
    children,
    ...rest
}: ButtonProps) {
    return (
        <button
            className={`luma-btn luma-btn--${variant} ${full ? 'luma-btn--full' : ''} ${className}`.trim()}
            {...rest}
        >
            {children}
        </button>
    )
}

export function Price({ amount, className = '' }: { amount: string; className?: string }) {
    return <span className={`tabular ${className}`.trim()}>{amount}</span>
}

export type BadgeTone = 'neutral' | 'rose' | 'ok' | 'warn' | 'err'

export function Badge({
    tone = 'neutral',
    children,
    className = '',
}: {
    tone?: BadgeTone
    children: ReactNode
    className?: string
}) {
    return <span className={`luma-badge luma-badge--${tone} ${className}`.trim()}>{children}</span>
}

export function Modal({
    title,
    onClose,
    children,
    surface = 'white',
    wide = false,
}: {
    title: string
    onClose: () => void
    children: ReactNode
    surface?: 'white' | 'ink'
    wide?: boolean
}) {
    const titleId = useId()
    const dialogRef = useRef<HTMLDialogElement>(null)

    useLayoutEffect(() => {
        const dialog = dialogRef.current
        if (!dialog) return
        const trigger = document.activeElement
        if (!dialog.open) dialog.showModal()
        return () => {
            if (dialog.open) dialog.close()
            if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
        }
    }, [])

    return (
        <dialog
            ref={dialogRef}
            onCancel={(e) => {
                e.preventDefault()
                onClose()
            }}
            onClick={(e) => {
                if (e.target === dialogRef.current) onClose()
            }}
            data-surface={surface}
            className={`luma-modal ${wide ? 'luma-modal--wide' : ''}`}
            aria-labelledby={titleId}
        >
            <div className="luma-modal__head">
                <h2 id={titleId}>{title}</h2>
                <button type="button" className="luma-icon-btn" aria-label="Close" onClick={onClose}>
                    <X size={20} />
                </button>
            </div>
            <div className="luma-modal__body">{children}</div>
        </dialog>
    )
}
