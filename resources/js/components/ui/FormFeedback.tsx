import { useEffect, useId, useRef } from 'react'

interface Feedback {
    busy?: boolean
    pending?: string
    progress?: number
    errors?: Record<string, string>
}

// Laravel returns dotted keys, while nested controls use HTML bracket names.
function control(form: HTMLFormElement, key: string) {
    const parts = key.replace(/^settings\./, '').split('.')
    const name =
        parts[0] +
        parts
            .slice(1)
            .map((part) => '[' + part + ']')
            .join('')
    const match = form.elements.namedItem(name) || form.elements.namedItem(parts[0])
    if (match instanceof HTMLElement && !match.matches('[type=hidden]')) return match
    if (parts[0] === 'charges' && parts[2] === 'amount')
        return form.querySelectorAll<HTMLInputElement>('[name=charge]')[Number(parts[1])]
}

// Keep the error summary and the addressed controls linked, even in a repeated row.
export function FormFeedback({ busy, pending = 'Saving changes…', progress, errors }: Feedback) {
    const summary = useRef<HTMLDivElement>(null)
    const id = useId()
    const entries = Object.entries(errors ?? {})
    useEffect(() => {
        const element = summary.current
        const form = element?.closest('form')
        if (!element || !form || !errors || busy) return
        const cleanup: (() => void)[] = []
        Object.keys(errors).forEach((field, i) => {
            const target = control(form, field)
            const link = element.querySelector<HTMLButtonElement>('[data-index="' + i + '"]')
            if (!target || !link) return
            const old = target.getAttribute('aria-invalid')
            const message = target.getAttribute('aria-errormessage')
            link.hidden = false
            target.setAttribute('aria-invalid', 'true')
            target.setAttribute('aria-errormessage', link.parentElement!.id)
            cleanup.push(() => {
                if (old) target.setAttribute('aria-invalid', old)
                else target.removeAttribute('aria-invalid')
                if (message) target.setAttribute('aria-errormessage', message)
                else target.removeAttribute('aria-errormessage')
                link.hidden = true
            })
        })
        element.focus()
        return () => cleanup.forEach((reset) => reset())
    }, [errors, busy])
    if (busy)
        return (
            <div role="status" className="row">
                {pending}
                {progress !== undefined && (
                    <progress aria-label="Upload progress" max={100} value={progress}>
                        {progress}%
                    </progress>
                )}
            </div>
        )
    if (!entries.length) return null
    return (
        <div ref={summary} role="alert" tabIndex={-1} className="luma-alert luma-alert--err">
            {entries.map(([field, error], i) => (
                <p key={field} id={id + '-' + i}>
                    {error}{' '}
                    <button
                        className="under"
                        hidden
                        data-index={i}
                        type="button"
                        onClick={(e) => control(e.currentTarget.form!, field)?.focus()}
                    >
                        Go to field
                    </button>
                </p>
            ))}
        </div>
    )
}
