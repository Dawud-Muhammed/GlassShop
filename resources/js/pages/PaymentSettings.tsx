import { router, usePage } from '@inertiajs/react'
import { useState, type FormEvent } from 'react'
import { ShopHead } from '../components/ShopHead'
import { FileField } from '../components/ui/FileField'
import { FormFeedback } from '../components/ui/FormFeedback'
import type { Shared } from '../types'

export type Method = {
    id: number
    provider: string
    account: string
    holder: string
    instructions: string
    active?: boolean
    qr: boolean
}

export default function PaymentSettings({
    methods,
    paymentHours,
    retiredThrough,
}: {
    methods: Method[]
    paymentHours: number
    retiredThrough: number
}) {
    const { workspace, shop } = usePage<Shared>().props
    const [active, setActive] = useState('')
    const [busy, setBusy] = useState(false)
    const [errors, setErrors] = useState<Record<string, string>>({})
    const [progress, setProgress] = useState<number>()
    const [qr, setQr] = useState<File | null>(null)
    function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        if (busy) return
        const form = e.currentTarget
        const data = new FormData(form)
        data.set('branch_id', String(workspace?.branch_id))
        data.set('currency', shop.currency)
        setBusy(true)
        setActive(form.id)
        setErrors({})
        setProgress(undefined)
        router.post('/admin/payments', data, {
            preserveScroll: true,
            onProgress: (event) => setProgress(event?.percentage),
            onError: setErrors,
            onSuccess: () => {
                if (form.id === 'new-method') {
                    form.reset()
                    setQr(null)
                }
            },
            onFinish: () => setBusy(false),
        })
    }
    const feedback = (id: string) =>
        active === id && (
            <FormFeedback
                busy={busy}
                errors={errors}
                progress={id === 'new-method' && qr ? progress : undefined}
            />
        )
    return (
        <section className="desk stack">
            <ShopHead title="Payment destinations" />
            <h1>Payment destinations</h1>
            <p>
                Customers see active {shop.currency} destinations for this branch after order acceptance. To
                change an account, add its replacement and disable the previous entry.
            </p>
            <form id="new-method" className="panel stack" onSubmit={submit}>
                <h2>Add a destination</h2>
                <div className="grid-fields">
                    <label>
                        Provider
                        <input
                            required
                            name="provider"
                            maxLength={60}
                            list="payment-providers"
                            defaultValue="Bank transfer"
                        />
                        <datalist id="payment-providers">
                            {Array.from(
                                new Set([
                                    'Bank transfer',
                                    'Telebirr',
                                    'M-PESA',
                                    ...methods.map((m) => m.provider),
                                ]),
                            ).map((name) => (
                                <option key={name} value={name} />
                            ))}
                        </datalist>
                    </label>
                    <label>
                        Account holder
                        <input name="holder" required maxLength={100} />
                    </label>
                    <label>
                        Account or wallet number
                        <input name="account" required maxLength={80} />
                    </label>
                </div>
                <FileField
                    name="qr"
                    label="Optional QR image"
                    kind="qr"
                    value={qr}
                    onChange={setQr}
                    disabled={busy}
                    hint="Maximum 2048 × 2048 pixels. Customers can download this after acceptance."
                />
                <label>
                    Instructions including bank or wallet details
                    <textarea required name="instructions" maxLength={800} />
                </label>
                {feedback('new-method')}
                <div className="actions">
                    <button className="btn" disabled={busy}>
                        Add and activate
                    </button>
                </div>
            </form>
            <div className="panel stack">
                <h2>Receiving accounts</h2>
                {!methods.length && <p>No destinations yet. Payment windows are paused.</p>}
                {methods.map((m) => (
                    <form id={'method-' + m.id} className="actions" key={m.id} onSubmit={submit}>
                        <input type="hidden" name="id" value={m.id} />
                        <input type="hidden" name="active" value={m.active ? '0' : '1'} />
                        <strong>
                            {m.provider} · {m.holder} · {m.account}
                        </strong>
                        <span>
                            {m.instructions}
                            {m.qr ? ' · QR attached' : ''}
                        </span>
                        {m.id <= retiredThrough ? (
                            <span>Retired after currency change</span>
                        ) : (
                            <button className={m.active ? 'btn danger' : 'btn secondary'} disabled={busy}>
                                {m.active ? 'Deactivate' : 'Activate'}
                            </button>
                        )}
                        {feedback('method-' + m.id)}
                    </form>
                ))}
            </div>
            <form id="payment-window" className="panel stack" onSubmit={submit}>
                <h2>Payment window</h2>
                <p>
                    Begins after acceptance. Pending reviews and partially paid orders stay reserved. Changes
                    apply to new windows.
                </p>
                <div className="actions">
                    <label>
                        Hours before expiry
                        <input
                            key={paymentHours}
                            name="payment_hours"
                            required
                            type="number"
                            min={1}
                            max={720}
                            defaultValue={paymentHours}
                        />
                    </label>
                    <button className="btn secondary" disabled={busy}>
                        Save window
                    </button>
                </div>
                {feedback('payment-window')}
            </form>
        </section>
    )
}
