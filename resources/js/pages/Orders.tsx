import { Link, router, usePage } from '@inertiajs/react'
import { memo, useState, type FormEvent } from 'react'
import { ArrowRight, CircleCheck, Clock, Download, Package, ShieldCheck } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { QrCode } from '../components/QrCode'
import { Badge, Modal } from '../components/ui/Primitives'
import { FileField } from '../components/ui/FileField'
import { FormFeedback } from '../components/ui/FormFeedback'
import { useFilter } from '../components/ui/useFilter'
import {
    type Region,
    type Shared,
    money as formatMoney,
    stamp,
    calendarDate,
    currencyStep,
    major,
    minor,
} from '../types'
import type { Method } from './PaymentSettings'
import '../../css/order-flow.css'

type Item = {
    frame_id: number
    sku: string
    name: string
    quantity: number
    price: number
    variant: {
        fit?: string
        finish?: string
        size?: string
        color_name?: string
        lens_type?: string
        lens_color?: string
        frame_width?: number
        lens_height?: number
    }
}
type Event = { id: number; action: string; status: string; reason?: string; created_at: string }
type Charge = { label: string; amount: number; included?: boolean }
type Quote = {
    id: number
    charges: Charge[]
    status: string
    total: number
    reason?: string
    created_at: string
}
type Payment = {
    id: number
    provider: string
    reference: string
    destination: Method
    repeated: boolean
    amount: number
    payment_date: string
    status: string
    reason?: string
    created_at: string
}
type Refund = {
    id: number
    status: string
    amount: number
    reason: string
    decision?: string
    reference?: string
    created_at: string
}
type Order = {
    id: number
    number: string
    revision: number
    branch_id: number
    branch_name: string
    status: string
    created_at: string
    name: string
    phone: string
    address: string | null
    lens: string
    fulfillment: string
    items: Item[]
    terms: Partial<Region> & {
        policies?: string
        lens?: { id: string; label: string; amount: number }
        handover_policy?: string
        preparation?: string
        branch_hours?: string
        pickup?: string
        delivery?: string
        branch_phone?: string
        branch_address?: string
    }
    total: number
    paid: number
    refunded: number
    payment_state: string | null
    rx_status: string | null
    has_prescription: boolean
    cancel_pending: boolean
    expires_at: string | null
    methods: Method[]
    actions: string[]
    events: Event[]
    quotes: Quote[]
    payments: Payment[]
    refunds: Refund[]
    pickup_code: string | null
    handover: { collector: string; collector_type: string; created_at: string } | null
    reviews: { id: number; attached: boolean; notes?: string; status: string; created_at: string }[]
    returns: { frame_id: number; quantity: number; resellable: boolean; created_at: string }[]
}
type Props = {
    orders: Order[]
    staff: boolean
    historyBranches: { id: number; name: string }[]
    counts: Record<string, number>
    status: string
    search: string
    filterBranch: number
    filterCustomer: number | null
    previous: string | null
    next: string | null
}
const label: Record<string, string> = {
    requested: 'Requested',
    ready: 'Ready for pickup',
    document_note: 'Record document correction',
    accept: 'Accept order',
    reject: 'Reject order',
    quote: 'Send revised quote',
    agree: 'Accept quote',
    correction: 'Request correction',
    decline: 'Decline quote',
    pay: 'Submit payment proof',
    report_transfer: 'I paid but cannot upload',
    resolve_transfer: 'Resolve transfer inquiry',
    late_payment: 'Record reported transfer',
    optical: 'Optical review',
    review_payment: 'Start payment review',
    verify_payment: 'Verify transfer',
    reject_payment: 'Reject proof',
    request_cancel: 'Request cancellation',
    deny_cancel: 'Decline cancellation',
    approve_cancel: 'Approve cancellation',
    review_prescription: 'Review optical requirements',
    upload_prescription: 'Upload correction',
    prepare: 'Start preparation',
    mark_ready: 'Mark ready',
    complete: 'Record handover',
    request_refund: 'Request refund',
    approve_refund: 'Approve refund',
    reject_refund: 'Reject refund',
    send_refund: 'Record repayment',
    verify_refund: 'Verify repayment',
    receive_return: 'Inspect return',
}
const title = (v: string) =>
    label[v] ||
    v
        .replaceAll('_', ' ')
        .replaceAll('-', ' ')
        .replace(/^./, (c) => c.toUpperCase())
const reasonActions = [
    'document_note',
    'reject',
    'correction',
    'decline',
    'request_cancel',
    'approve_cancel',
    'deny_cancel',
    'request_refund',
    'approve_refund',
    'reject_refund',
    'reject_payment',
    'resolve_transfer',
]
const open = ['requested', 'accepted', 'confirmed', 'preparing', 'ready']

function Action({
    order: o,
    action,
    staff,
    close,
}: {
    order: Order
    action: string
    staff: boolean
    close: () => void
}) {
    const [busy, setBusy] = useState(false)
    const [errors, setErrors] = useState<Record<string, string>>({})
    const [attachment, setAttachment] = useState<File | null>(null)
    const [progress, setProgress] = useState<number>()
    const [revision] = useState(o.revision)
    const changed = o.revision !== revision || !o.actions.includes(action)
    const [lines, setLines] = useState(1)
    const [chosen, setChosen] = useState(o.methods[0]?.id)
    const method = o.methods.find((m) => m.id === chosen)
    const payment = o.payments[0]
    const refund = o.refunds[0]
    const due = o.total - o.paid
    const money = (amount: number) => formatMoney(amount, o.terms)
    const step = currencyStep(o.terms)
    const parse = (v: FormDataEntryValue | null) => String(minor(String(v), o.terms))
    function send(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        if (busy || changed) return
        const form = new FormData(e.currentTarget)
        try {
            if (form.has('amount')) form.set('amount', parse(form.get('amount')))
            form.getAll('charge').forEach((v, i) => form.set('charges[' + i + '][amount]', parse(v)))
        } catch (error) {
            setErrors({ amount: error instanceof Error ? error.message : 'Check the entered amounts.' })
            return
        }
        form.delete('charge')
        form.set('revision', String(revision))
        if (staff) form.set('branch_id', String(o.branch_id))
        setBusy(true)
        setErrors({})
        setProgress(undefined)
        router.post((staff ? '/admin' : '') + '/orders/' + o.id + '/' + action, form, {
            preserveScroll: true,
            onProgress: (event) => setProgress(event?.percentage),
            onError: setErrors,
            onSuccess: close,
            onFinish: () => setBusy(false),
        })
    }

    if (changed)
        return (
            <Modal title="Order updated" onClose={close}>
                <div className="stack">
                    <p role="alert">
                        This order changed while you were working. Review the current status before
                        continuing.
                    </p>
                    <button className="btn" onClick={close}>
                        Review order
                    </button>
                </div>
            </Modal>
        )
    return (
        <Modal
            title={title(action)}
            onClose={() => {
                if (!busy) close()
            }}
        >
            <form className="stack" onSubmit={send} aria-busy={busy}>
                <p>
                    <strong>{o.number}</strong> · {o.branch_name} · {money(o.total)}
                </p>
                {action === 'document_note' && (
                    <p>
                        Identify the document and explain the correction. This adds a dated note for the
                        customer and retains the original document and amounts. Leave out account numbers and
                        clinical information.
                    </p>
                )}
                {action === 'accept' && (
                    <p>
                        Confirm stock, optical work and fulfillment. This accepts the displayed total and
                        enables payment instructions.
                    </p>
                )}
                {action === 'quote' && (
                    <>
                        <p>
                            Enter adjustments to the original request. Use a negative amount for a discount.
                            Existing lens and delivery charges stay in place and tax is recalculated. This
                            replaces any previous proposal.
                        </p>
                        {Array.from({ length: lines }, (_, i) => (
                            <div className="grid-fields" key={i}>
                                <label>
                                    Charge {i + 1}
                                    <input name={'charges[' + i + '][label]'} required maxLength={80} />
                                </label>
                                <label>
                                    {o.terms.currency}
                                    <input name="charge" type="number" step={step} required />
                                </label>
                            </div>
                        ))}
                        <div className="actions">
                            {lines < 12 && (
                                <button
                                    type="button"
                                    className="btn secondary"
                                    onClick={() => setLines(lines + 1)}
                                >
                                    Add line
                                </button>
                            )}
                            {lines > 1 && (
                                <button
                                    type="button"
                                    className="btn secondary"
                                    onClick={() => setLines(lines - 1)}
                                >
                                    Remove last
                                </button>
                            )}
                        </div>
                    </>
                )}
                {action === 'agree' && (
                    <p>
                        You agree to the revised total of <strong>{money(o.quotes[0].total)}</strong>. Payment
                        instructions will follow.
                    </p>
                )}
                {action === 'review_prescription' && (
                    <>
                        <label>
                            Optical status
                            <select name="rx_status">
                                <option value="approved">Approved for preparation</option>
                                <option value="correction">Ask for a corrected file</option>
                                <option value="fitting">Request a fitting visit</option>
                            </select>
                        </label>
                        <label>
                            Requirements or next steps for the customer
                            <textarea required name="notes" maxLength={2000} />
                        </label>
                    </>
                )}
                {action === 'report_transfer' && (
                    <p>
                        Use this only if you already sent money and cannot submit proof. The branch will hold
                        your order while it investigates. Contact the branch with the original reference and
                        receipt. Do not send another transfer.
                    </p>
                )}
                {action === 'prepare' && (
                    <p>
                        Confirm the agreed frame, size, lens work and accessories against the accepted order.{' '}
                        {o.terms.preparation}
                    </p>
                )}
                {action === 'pay' && method && (
                    <>
                        <label>
                            Payment method
                            <select
                                name="method_id"
                                value={chosen}
                                onChange={(e) => setChosen(Number(e.target.value))}
                            >
                                {o.methods.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {m.provider} · {m.holder} · {m.account}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <div className="order-note">
                            <strong>
                                {method.holder} · {method.account}
                            </strong>
                            <p>{method.instructions}</p>
                            {method.qr && (
                                <a className="under" href={'/orders/' + o.id + '/files/qr/' + method.id}>
                                    Download QR image
                                </a>
                            )}
                        </div>
                        <p>
                            Balance {money(due)}. Submit a receipt for a transfer already sent. Contact the
                            branch before sending more funds if anything differs.
                        </p>
                    </>
                )}
                {action === 'verify_payment' && (
                    <p>
                        Check {payment.provider} · {payment.destination.holder}. Enter the actual transfer
                        details from the receiving account.
                    </p>
                )}
                {action === 'late_payment' && (
                    <>
                        <p>
                            Use a receipt supplied by the customer. It will be visible to them.
                            {['expired', 'cancelled'].includes(o.status) &&
                                ' Verified funds on this closed order are eligible for a refund only.'}
                        </p>
                        <label>
                            Provider
                            <input
                                required
                                name="provider"
                                maxLength={60}
                                placeholder="Provider on the receipt"
                            />
                        </label>
                    </>
                )}
                {['verify_payment', 'late_payment'].includes(action) && (
                    <label>
                        Receiving account number
                        <input required name="account" maxLength={100} autoComplete="off" />
                    </label>
                )}
                {['late_payment', 'pay', 'verify_payment', 'verify_refund', 'request_refund'].includes(
                    action,
                ) && (
                    <label>
                        Amount in {o.terms.currency}
                        <input
                            required
                            name="amount"
                            type="number"
                            min={step}
                            step={step}
                            max={
                                action === 'request_refund' ? major(o.paid - o.refunded, o.terms) : undefined
                            }
                            defaultValue={action === 'pay' ? major(due, o.terms) : undefined}
                        />
                    </label>
                )}
                {['late_payment', 'pay', 'verify_payment', 'verify_refund', 'send_refund'].includes(
                    action,
                ) && (
                    <label>
                        Transaction reference
                        <input required name="reference" maxLength={100} autoComplete="off" />
                    </label>
                )}
                {['late_payment', 'pay', 'verify_payment'].includes(action) && (
                    <label>
                        Payment date
                        <input name="payment_date" type="date" required />
                    </label>
                )}
                {['late_payment', 'pay', 'upload_prescription', 'send_refund'].includes(action) && (
                    <FileField
                        name={action === 'upload_prescription' ? 'prescription' : 'evidence'}
                        label={action === 'upload_prescription' ? 'Prescription' : 'Receipt or screenshot'}
                        kind="document"
                        required
                        disabled={busy}
                        value={attachment}
                        onChange={setAttachment}
                    />
                )}
                {['verify_payment', 'verify_refund'].includes(action) && (
                    <label>
                        <input type="checkbox" name="matched" required /> I verified the amount, account,
                        reference and date against the actual funds.
                    </label>
                )}
                {(action === 'reject_payment' ||
                    action === 'resolve_transfer' ||
                    (action === 'reject_refund' && refund.status === 'submitted')) && (
                    <label>
                        <input type="checkbox" name="resolved" required /> I resolved any pending transfer or
                        mismatch. No funds are outstanding for this attempt.
                    </label>
                )}
                {action === 'mark_ready' && (
                    <label>
                        <input type="checkbox" name="checked" required /> I checked the frame, lenses and
                        accessories against the accepted order.
                    </label>
                )}
                {action === 'complete' && (
                    <>
                        <label>
                            Single-use pickup code
                            <input name="code" required autoComplete="off" maxLength={20} />
                        </label>
                        <label>
                            Collector name
                            <input name="collector" required maxLength={100} />
                        </label>
                        <label>
                            <input name="checked" type="checkbox" required /> I verified the{' '}
                            {o.fulfillment === 'delivery' ? 'owner’s authorized representative' : 'customer'}{' '}
                            and handed over the package.
                        </label>
                        <label>
                            Optional handover notes
                            <textarea name="notes" maxLength={500} />
                        </label>
                    </>
                )}
                {action === 'receive_return' && (
                    <>
                        <label>
                            Returned item
                            <select name="frame_id">
                                {o.items.map((item) => (
                                    <option key={item.frame_id} value={item.frame_id}>
                                        {item.name} · {item.sku}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Received quantity
                            <input type="number" min={1} max={10} name="quantity" required />
                        </label>
                        <label>
                            Condition
                            <select name="resellable">
                                <option value="0">Unavailable</option>
                                <option value="1">Resellable</option>
                            </select>
                        </label>
                        <label>
                            Receipt and inspection notes
                            <textarea required name="inspection" maxLength={500} />
                        </label>
                    </>
                )}
                {['decline', 'reject', 'approve_cancel'].includes(action) && (
                    <p>
                        This closes the order and releases its reserved stock. Any verified payment is
                        refunded separately.
                    </p>
                )}
                {['send_refund', 'verify_refund', 'approve_refund'].includes(action) && (
                    <p>
                        Refund amount {money(refund.amount)} · {refund.reason}
                    </p>
                )}
                {o.terms.policies && (action.includes('refund') || action.includes('cancel')) && (
                    <details>
                        <summary>Terms accepted for this order</summary>
                        <p>{o.terms.policies}</p>
                    </details>
                )}
                {reasonActions.includes(action) && (
                    <label>
                        Reason visible to the customer and shop
                        <textarea required maxLength={500} name="reason" />
                    </label>
                )}
                <FormFeedback
                    busy={busy}
                    progress={attachment ? progress : undefined}
                    pending={
                        attachment && progress !== 100
                            ? 'Uploading private file…'
                            : 'Waiting for confirmation…'
                    }
                    errors={errors}
                />
                <div className="actions">
                    <button
                        disabled={busy}
                        className={
                            [
                                'reject',
                                'reject_payment',
                                'reject_refund',
                                'decline',
                                'approve_cancel',
                            ].includes(action)
                                ? 'btn danger'
                                : 'btn'
                        }
                    >
                        {title(action)}
                    </button>
                    <button type="button" disabled={busy} className="btn secondary" onClick={close}>
                        Back
                    </button>
                </div>
            </form>
        </Modal>
    )
}

const OrderCard = memo(function OrderCard({ order: o, staff }: { order: Order; staff: boolean }) {
    const { workspace } = usePage<Shared>().props
    const [selected, setSelected] = useState('')
    const money = (amount: number) => formatMoney(amount, o.terms)
    const time = (instant: string) => stamp(instant, o.terms)
    const allowed = (p: string) => workspace?.permissions.includes(p)
    const latest = o.quotes[0]
    const needsMethod = o.actions.includes('pay') && !o.methods.length
    const actions = o.actions.filter((a) => !(a === 'pay' && needsMethod))
    const delivery = o.fulfillment === 'delivery'
    const stage = open.indexOf(o.status)
    const canSeeRx = !staff || allowed('prescriptions.view')
    const incoming = o.status === 'requested' && latest?.status !== 'pending' && o.rx_status !== 'correction'
    const approved = o.quotes.find((q) => q.status === 'accepted')
    const invoice =
        (o.paid > 0 || ['accepted', 'confirmed', 'preparing', 'ready', 'completed'].includes(o.status)) &&
        (!staff || allowed('payments.view'))
    return (
        <article className="panel stack order-flow" id={'order-' + o.id}>
            <div className="order-heading">
                <div>
                    <p className="muted small">
                        {o.branch_name} · {time(o.created_at)}
                    </p>
                    <h2>{o.number}</h2>
                </div>
                <div className="actions">
                    <Badge tone={o.status === 'completed' ? 'ok' : 'neutral'}>{title(o.status)}</Badge>
                    {o.payment_state && <Badge tone="rose">{o.payment_state}</Badge>}
                </div>
            </div>
            {staff && o.name && (
                <p>
                    <strong>{o.name}</strong> · {o.phone}
                </p>
            )}
            {!staff && stage >= 0 && (
                <ol className="order-progress" aria-label="Progress">
                    {[...open, 'completed'].map((s, i) => (
                        <li
                            key={s}
                            className={i <= stage ? 'done' : ''}
                            aria-current={i === stage ? 'step' : undefined}
                        >
                            {title(s)}
                        </li>
                    ))}
                </ol>
            )}
            <p>
                {delivery
                    ? 'Owner-arranged delivery' + (o.address ? ' · ' + o.address : '')
                    : 'Pickup · ' + (o.terms.branch_address || o.branch_name)}{' '}
                · {o.terms.lens?.label || title(o.lens || 'frame-only')}
            </p>
            {!staff && !o.cancel_pending && incoming && (
                <p className="order-note">
                    Your branch is reviewing the request. Wait for acceptance or a revised quote before
                    paying.
                </p>
            )}
            {o.payment_state === 'Transfer inquiry' && (
                <p className="order-note">
                    A transfer was reported. The reservation is protected while the branch checks. Attach the
                    original receipt if available. Do not transfer more money.
                </p>
            )}
            {['Under review', 'Proof submitted'].includes(o.payment_state || '') && !staff && stage >= 0 && (
                <p className="order-note">
                    The branch will verify your proof against its statement. Your items are reserved. Please
                    wait before sending more funds.
                </p>
            )}
            {o.cancel_pending && (
                <p className="order-note">Cancellation requested. Handover is paused pending review.</p>
            )}
            {['expired', 'cancelled'].includes(o.status) && (
                <p className="order-note">
                    The reservation has ended. Any verified late transfer is eligible for a refund only.
                    {!staff &&
                        ' If you already paid, contact the branch with your receipt. Do not send another payment.'}
                    {o.terms.branch_phone && ' ' + o.terms.branch_phone}
                </p>
            )}
            {o.status === 'ready' && !o.cancel_pending && (
                <div className="order-note">
                    <p>
                        {delivery
                            ? 'Waiting for the owner’s authorized representative to collect the package.'
                            : 'Ready for collection at ' + o.branch_name + '.'}
                    </p>
                    <p>
                        {[o.terms.branch_hours, o.terms.branch_phone, o.terms.handover_policy]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                    {o.pickup_code && (
                        <div className="actions">
                            <QrCode size={88} value={o.pickup_code} label="Single-use pickup code" />
                            <strong>Pickup code · {o.pickup_code}</strong>
                        </div>
                    )}
                    {o.pickup_code && (
                        <p>
                            {delivery
                                ? 'Share the code only with the authorized collector.'
                                : 'Show the code to staff at pickup.'}
                        </p>
                    )}
                </div>
            )}
            {o.status === 'completed' && (
                <p className="actions">
                    <CircleCheck size={18} />
                    {delivery ? 'Handed to delivery representative' : 'Collected by customer'}
                    {o.handover ? ' · ' + o.handover.collector + ' · ' + time(o.handover.created_at) : ''}
                </p>
            )}
            <div>
                {o.items.map((item) => (
                    <div className="line" key={item.frame_id}>
                        <span>
                            {item.name} × {item.quantity}
                            <br />
                            <small className="muted">
                                {[
                                    item.sku,
                                    item.variant.color_name,
                                    item.variant.finish,
                                    item.variant.fit,
                                    item.variant.size,
                                    item.variant.lens_type,
                                    item.variant.lens_color,
                                    item.variant.frame_width && item.variant.frame_width + ' mm overall',
                                    item.variant.lens_height && item.variant.lens_height + ' mm lens height',
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </small>
                        </span>
                        <span>{money(item.price * item.quantity)}</span>
                    </div>
                ))}
                {approved?.charges.map((c, i) => (
                    <div className="line" key={i}>
                        <span>
                            {c.label}
                            {c.included && ' (included)'}
                        </span>
                        {money(c.amount)}
                    </div>
                ))}
                <div className="line total-row">
                    <strong>{o.status === 'requested' ? 'Request total' : 'Order total'}</strong>
                    <strong>{money(o.total)}</strong>
                </div>
                {o.paid > 0 && (
                    <div className="line">
                        <span>Verified</span>
                        {money(o.paid)}
                    </div>
                )}
                {o.refunded > 0 && (
                    <div className="line">
                        <span>Refunded</span>
                        {money(o.refunded)}
                    </div>
                )}
                {o.status === 'accepted' && o.paid !== undefined && (
                    <div className="line">
                        <strong>Balance</strong>
                        {money(o.total - o.paid)}
                    </div>
                )}
            </div>
            {invoice && (
                <a className="under" href={'/orders/' + o.id + '/invoice'} target="_blank" rel="noreferrer">
                    Print invoice
                </a>
            )}
            {latest?.status === 'pending' && (
                <div className="order-note">
                    <h3>Revised quote</h3>
                    {latest.charges.map((c, i) => (
                        <div className="line" key={i}>
                            <span>
                                {c.label}
                                {c.included && ' (included)'}
                            </span>
                            {money(c.amount)}
                        </div>
                    ))}
                    <div className="line">
                        <strong>Revised total</strong>
                        <strong>{money(latest.total)}</strong>
                    </div>
                </div>
            )}
            {o.rx_status && (
                <div className="actions">
                    <ShieldCheck size={18} /> Prescription · {title(o.rx_status)}
                    {canSeeRx && o.has_prescription && (!staff || allowed('prescriptions.download')) && (
                        <a className="under" href={'/orders/' + o.id + '/prescription'}>
                            Download prescription
                        </a>
                    )}
                </div>
            )}
            {o.reviews[0]?.notes && <p className="order-note">{o.reviews[0].notes}</p>}
            {needsMethod && (
                <p className="order-note">
                    This branch has no active payment destination. Wait for the branch to confirm before
                    paying.
                </p>
            )}
            {o.expires_at && o.paid === 0 && !o.cancel_pending && (
                <p className="actions">
                    <Clock size={16} /> Payment window ends {time(o.expires_at)}
                </p>
            )}
            {o.payments.map((p) => (
                <section className="order-note" key={p.id}>
                    <strong>
                        {title(p.status)} · {money(p.amount)}
                    </strong>
                    {staff && p.repeated && (
                        <p role="alert">
                            This evidence matches another submission. Reconcile both transfers before
                            crediting any funds.
                        </p>
                    )}
                    {['submitted', 'review'].includes(p.status) && p.amount > o.total - o.paid && (
                        <p role="alert">
                            The amount exceeds the outstanding balance. Staff must reconcile the difference
                            before any credit. Do not pay again.
                        </p>
                    )}
                    <p>
                        {p.provider} · {p.destination.holder} · {p.destination.account}
                    </p>
                    <p>
                        Reference {p.reference} · {calendarDate(p.payment_date, o.terms)}
                    </p>
                    {p.reason && <p>{p.reason}</p>}
                    <div className="actions">
                        {(!staff || allowed('payments.download')) && (
                            <a className="under" href={'/orders/' + o.id + '/files/payments/' + p.id}>
                                Payment proof
                            </a>
                        )}
                        {p.status === 'verified' && (
                            <a
                                className="under"
                                href={'/orders/' + o.id + '/receipts/' + p.id}
                                target="_blank"
                                rel="noreferrer"
                            >
                                <Download size={16} /> Receipt
                            </a>
                        )}
                    </div>
                </section>
            ))}
            {o.refunds.map((f) => (
                <div className="order-note" key={f.id}>
                    <strong>
                        Refund {title(f.status)} · {money(f.amount)}
                    </strong>
                    <p>
                        {f.reason} {f.decision}
                    </p>
                    {f.reference && (
                        <p>
                            Repayment reference {f.reference}{' '}
                            {staff && allowed('refunds.download') && (
                                <a className="under" href={'/orders/' + o.id + '/files/refunds/' + f.id}>
                                    Evidence
                                </a>
                            )}
                        </p>
                    )}
                </div>
            ))}
            {o.returns.map((v, i) => (
                <p key={i}>
                    Return received · {o.items.find((item) => item.frame_id === v.frame_id)?.sku} ×{' '}
                    {v.quantity} · {time(v.created_at)}
                </p>
            ))}
            <div className="actions">
                {actions.map((action, i) => (
                    <button
                        className={'btn' + (i || action === 'request_cancel' ? ' secondary' : '')}
                        key={action}
                        onClick={() => setSelected(action)}
                    >
                        {title(action)}
                    </button>
                ))}
            </div>
            <details>
                <summary>Timeline, quotes & terms</summary>
                <div className="stack">
                    {o.events.map((e) => (
                        <div key={e.id}>
                            <p className="muted small">{time(e.created_at)}</p>
                            <strong>
                                {title(e.action)} · {title(e.status)}
                            </strong>
                            {e.reason && <p>{e.reason}</p>}
                        </div>
                    ))}
                    <h3>Quote history</h3>
                    {o.quotes.map((q) => (
                        <div key={q.id}>
                            <p>
                                {time(q.created_at)} · {title(q.status)} · {money(q.total)}
                            </p>
                            {q.charges.map((c, i) => (
                                <p className="small" key={i}>
                                    {c.label}
                                    {c.included && ' (included)'} · {money(c.amount)}
                                </p>
                            ))}
                        </div>
                    ))}
                    {o.reviews.map((v, i) => (
                        <p key={i}>
                            {time(v.created_at)} · {title(v.status)} · {v.notes}{' '}
                            {v.attached && (!staff || allowed('prescriptions.download')) && (
                                <a
                                    className="under"
                                    href={'/orders/' + o.id + '/files/prescriptions/' + v.id}
                                >
                                    Prescription at this review
                                </a>
                            )}
                        </p>
                    ))}
                    {o.name && (
                        <p>
                            {o.name} · {o.phone}
                        </p>
                    )}
                    <p>
                        {[o.terms.branch_phone, delivery ? o.terms.delivery : o.terms.pickup]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                    {o.terms.policies && <p>{o.terms.policies}</p>}
                </div>
            </details>
            {selected && <Action order={o} action={selected} staff={staff} close={() => setSelected('')} />}
        </article>
    )
})

export default function Orders({
    orders,
    staff,
    historyBranches,
    status,
    counts,
    search,
    filterBranch,
    filterCustomer,
    previous,
    next,
}: Props) {
    const { workspace, success } = usePage<Shared>().props
    const path = staff ? '/admin/orders' : '/orders'
    const filter = useFilter(path)
    const statuses = [
        'active',
        'past',
        ...open,
        'completed',
        'rejected',
        'cancelled',
        'expired',
        'cancellations',
    ]
    if (workspace?.permissions.includes('prescriptions.view')) statuses.push('optical')
    if (workspace?.permissions.includes('payments.view')) statuses.push('payments')
    if (workspace?.permissions.includes('refunds.view')) statuses.push('refunds')
    const filterParam = filterCustomer
        ? '&customer=' + filterCustomer
        : filterBranch
          ? '&branch_id=' + filterBranch
          : ''
    const heading = staff ? 'Branch orders' : 'My orders'
    const active = open.reduce((n, k) => n + (counts[k] || 0), 0)
    return (
        <div className="desk stack order-desk">
            <ShopHead title={heading} />
            <h1>{heading}</h1>
            {success && (
                <p className="order-note" role="status">
                    {success}
                </p>
            )}
            <nav className="actions" aria-label="Order summary">
                <Link href={path + '?status=active' + filterParam} className="btn secondary">
                    {active} active
                </Link>
                <Link href={path + '?status=past' + filterParam} className="btn secondary">
                    {Object.values(counts).reduce((a, b) => a + b, 0) - active} past
                </Link>
                {!staff && (
                    <Link href="/account" className="under">
                        Profile & security
                    </Link>
                )}
            </nav>
            {filterCustomer && (
                <div className="actions">
                    <span>Customer #{filterCustomer}</span>
                    <Link className="under" href={path}>
                        Clear customer filter
                    </Link>
                    <Link className="under" href="/admin/customers">
                        Customer directory
                    </Link>
                </div>
            )}
            <form
                key={[search, status, filterBranch, filterCustomer].join('-')}
                className="actions"
                onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    filter.apply({
                        ...(filterCustomer ? { customer: String(filterCustomer) } : {}),
                        q: String(f.get('q') || ''),
                        status: String(f.get('status') || ''),
                        branch_id: String(f.get('branch_id') || ''),
                    })
                }}
            >
                <label>
                    Search
                    <input
                        name="q"
                        defaultValue={search}
                        placeholder={
                            staff && !workspace?.permissions.includes('customers.view')
                                ? 'Order number'
                                : 'Order number or contact'
                        }
                    />
                </label>
                <label>
                    Show
                    <select name="status" defaultValue={status}>
                        <option value="">All orders</option>
                        {statuses.map((k) => (
                            <option key={k} value={k}>
                                {title(k)}
                            </option>
                        ))}
                    </select>
                </label>
                {!!historyBranches.length && (
                    <label>
                        Branch
                        <select name="branch_id" defaultValue={filterBranch}>
                            <option value="">All branches</option>
                            {historyBranches.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                <button className="btn" disabled={!!filter.pending}>
                    Filter
                </button>
                <FormFeedback busy={!!filter.pending} pending="Finding orders…" errors={filter.errors} />
                <Link href={path} className="under">
                    Clear
                </Link>
            </form>
            {!orders.length && (
                <div className="panel stack">
                    <Package size={32} />
                    <h2>No orders here</h2>
                    {!staff && (
                        <Link href="/#collection" className="actions">
                            Browse frames <ArrowRight size={16} />
                        </Link>
                    )}
                </div>
            )}
            {staff && status === 'payments' && orders.length > 0 && (
                <div className="table-wrap" tabIndex={0} role="region" aria-label="Payment review queue">
                    <table>
                        <thead>
                            <tr>
                                <th>Order</th>
                                <th>State</th>
                                <th>Provider</th>
                                <th>Submitted</th>
                                <th>Balance</th>
                            </tr>
                        </thead>
                        <tbody>
                            {orders.map((o) => (
                                <tr key={o.id}>
                                    <td>
                                        <a className="under" href={'#order-' + o.id}>
                                            {o.number}
                                        </a>
                                    </td>
                                    <td>{o.payment_state}</td>
                                    <td>{o.payments[0]?.provider || '—'}</td>
                                    <td>
                                        {o.payments[0] && o.payment_state !== 'Transfer inquiry'
                                            ? formatMoney(o.payments[0].amount, o.terms)
                                            : '—'}
                                    </td>
                                    <td>{formatMoney(o.total - o.paid, o.terms)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {orders.map((o) => (
                <OrderCard key={o.id + '-' + o.revision} order={o} staff={staff} />
            ))}
            <div className="actions">
                {previous && (
                    <Link href={previous} className="btn secondary">
                        Previous
                    </Link>
                )}
                {next && (
                    <Link href={next} className="btn">
                        Next
                    </Link>
                )}
            </div>
        </div>
    )
}
