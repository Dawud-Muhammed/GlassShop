import { router, usePage } from '@inertiajs/react'
import { useState, type FormEvent } from 'react'
import { ShopHead } from '../components/ShopHead'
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
}: {
    methods: Method[]
    paymentHours: number
}) {
    const { workspace, errors } = usePage<Shared>().props
    const [busy, setBusy] = useState(false)
    function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        const form = e.currentTarget
        const data = new FormData(form)
        data.set('branch_id', String(workspace?.branch_id))
        setBusy(true)
        router.post('/admin/payments', data, {
            preserveScroll: true,
            onSuccess: () => form.reset(),
            onFinish: () => setBusy(false),
        })
    }
    return (
        <section className="desk stack">
            <ShopHead title="Payment destinations" />
            <h1>Payment destinations</h1>
            <p>
                Customers see active destinations for this branch after order acceptance. To change an
                account, add its replacement and disable the previous entry.
            </p>
            {Object.keys(errors).length > 0 && (
                <p role="alert" className="luma-alert luma-alert--err">
                    {Object.values(errors).join(' ')}
                </p>
            )}
            <form className="panel stack" onSubmit={submit}>
                <h2>Add a destination</h2>
                <div className="grid-fields">
                    <label>
                        Provider
                        <select name="provider">
                            <option>Bank transfer</option>
                            <option>Telebirr</option>
                            <option>M-PESA</option>
                        </select>
                    </label>
                    <label>
                        Account holder
                        <input name="holder" required maxLength={100} />
                    </label>
                    <label>
                        Account or wallet number
                        <input name="account" required maxLength={80} />
                    </label>
                    <label>
                        Optional QR image, up to 2 MB
                        <input name="qr" type="file" accept="image/jpeg,image/png" />
                    </label>
                </div>
                <label>
                    Instructions including bank or wallet details
                    <textarea required name="instructions" maxLength={800} />
                </label>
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
                    <form className="actions" key={m.id} onSubmit={submit}>
                        <input type="hidden" name="id" value={m.id} />
                        <input type="hidden" name="active" value={m.active ? '0' : '1'} />
                        <strong>
                            {m.provider} · {m.holder} · {m.account}
                        </strong>
                        <span>
                            {m.instructions}
                            {m.qr ? ' · QR attached' : ''}
                        </span>
                        <button className="btn secondary" disabled={busy}>
                            {m.active ? 'Deactivate' : 'Activate'}
                        </button>
                    </form>
                ))}
            </div>
            <form className="panel stack" onSubmit={submit}>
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
            </form>
        </section>
    )
}
