import { stamp } from '../types'
import { Link, useForm, usePage } from '@inertiajs/react'
import { FormFeedback } from '../components/ui/FormFeedback'
import { useFilter } from '../components/ui/useFilter'
import { useUnsavedChanges } from '../components/ui/useUnsavedChanges'
import { useState, type FormEvent } from 'react'
import { ArrowRightLeft, Boxes, SlidersHorizontal } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { Pager, type Page } from '../components/DeskNav'
import type { Shared } from '../types'

type Option = { id: number; name: string; contact?: string }
type Stock = Option & {
    sku: string
    finish: string
    active: boolean
    physical: number
    reserved: number
    unavailable: number
    available: number
    threshold: number
}
type Movement = {
    id: number
    frame_id: number
    sku: string
    type: string
    quantity: number
    physical: number
    reserved: number
    unavailable: number
    reason: string
    reference: string
    actor: string | null
    created_at: string
    correction_id: number | null
    supplier: string | null
}
type Transfer = {
    id: number
    source_id: number
    destination_id: number
    quantity: number
    received: number | null
    status: string
    reason: string
    resolution: string | null
    source: string
    destination: string
    sku: string
}
type Props = {
    records: Page<Stock>
    suppliers: Option[]
    destinations: Option[]
    movements: Page<Movement>
    transfers: Page<Transfer> | null
    q: string
    filter: string
}
const operations = {
    receive: 'Receive stock',
    adjust: 'Adjust physical (+/−)',
    damage: 'Mark damaged',
    restore: 'Clear after inspection',
    discard: 'Discard unavailable units',
    loss: 'Report missing units',
    count: 'Reconcile physical count',
    threshold: 'Set low-stock threshold',
    correction: 'Correct physical (+/−)',
}

function EditStock({
    row,
    suppliers,
    destinations,
    close,
    transfer,
}: {
    row: Stock
    suppliers: Option[]
    destinations: Option[]
    close: () => void
    transfer: boolean
}) {
    const { workspace } = usePage<Shared>().props
    const form = useForm({
        branch_id: workspace!.branch_id,
        token: crypto.randomUUID(),
        frame_id: row.id,
        expected: row.physical,
        type: 'receive',
        quantity: '',
        reason: '',
        supplier_id: '',
        correction_id: '',
        reference: '',
        destination_id: '',
    })
    const type = form.data.type
    useUnsavedChanges(form.isDirty)
    return (
        <form
            className="stack"
            onSubmit={(e) => {
                e.preventDefault()
                if (form.processing) return
                form.post(transfer ? '/admin/transfers' : '/admin/inventory', {
                    preserveScroll: true,
                    onSuccess: close,
                })
            }}
        >
            <h3>
                {transfer ? 'Request transfer' : 'Record stock'} · {row.sku}
            </h3>
            <p>
                {row.physical} physical · {row.reserved} reserved · {row.unavailable} unavailable ·{' '}
                {row.available} available
            </p>
            <div className="grid-fields">
                {transfer ? (
                    <label>
                        Send to
                        <select
                            name="destination_id"
                            required
                            value={form.data.destination_id}
                            onChange={(e) => form.setData('destination_id', e.target.value)}
                        >
                            <option value="">Choose branch</option>
                            {destinations.map((b) => (
                                <option value={b.id} key={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : (
                    <label>
                        Movement
                        <select
                            name="type"
                            value={type}
                            onChange={(e) =>
                                form.setData({
                                    ...form.data,
                                    type: e.target.value,
                                    quantity: '',
                                    supplier_id: '',
                                    correction_id: '',
                                })
                            }
                        >
                            {Object.entries(operations).map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                <label>
                    {type === 'count'
                        ? 'Physical units counted'
                        : type === 'threshold'
                          ? 'Alert at or below'
                          : 'Quantity'}
                    <input
                        name="quantity"
                        required
                        type="number"
                        min={
                            ['adjust', 'correction'].includes(type)
                                ? -1000000
                                : ['count', 'threshold'].includes(type)
                                  ? 0
                                  : 1
                        }
                        max={transfer ? row.available : 1000000}
                        value={form.data.quantity}
                        onChange={(e) => form.setData('quantity', e.target.value)}
                    />
                </label>
                {!transfer && type === 'receive' && (
                    <label>
                        Supplier
                        <select
                            name="supplier_id"
                            value={form.data.supplier_id}
                            onChange={(e) => form.setData('supplier_id', e.target.value)}
                        >
                            <option value="">No supplier</option>
                            {suppliers.map((s) => (
                                <option value={s.id} key={s.id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                {!transfer && type === 'correction' && (
                    <label>
                        Original movement ID
                        <input
                            name="correction_id"
                            type="number"
                            min="1"
                            required
                            value={form.data.correction_id}
                            onChange={(e) => form.setData('correction_id', e.target.value)}
                        />
                    </label>
                )}
                {!transfer && (
                    <label>
                        Purchase or count reference
                        <input
                            name="reference"
                            required
                            maxLength={100}
                            value={form.data.reference}
                            onChange={(e) => form.setData('reference', e.target.value)}
                        />
                    </label>
                )}
                <label>
                    Reason
                    <input
                        name="reason"
                        required
                        maxLength={300}
                        value={form.data.reason}
                        onChange={(e) => form.setData('reason', e.target.value)}
                    />
                </label>
            </div>
            <FormFeedback
                busy={form.processing}
                errors={form.errors}
                pending={transfer ? 'Requesting transfer…' : 'Recording movement…'}
            />
            <div className="actions">
                <button className="btn" disabled={form.processing}>
                    {transfer ? 'Request transfer' : 'Save movement'}
                </button>
                <button type="button" className="btn secondary" disabled={form.processing} onClick={close}>
                    Close
                </button>
            </div>
        </form>
    )
}

function TransferRow({ t }: { t: Transfer }) {
    const { workspace: w } = usePage<Shared>().props
    const outgoing = t.source_id === w!.branch_id
    const actions = outgoing
        ? t.status === 'requested'
            ? ['authorize', 'reject', 'cancel']
            : t.status === 'authorized'
              ? ['dispatch', 'cancel']
              : []
        : t.status === 'dispatched'
          ? ['receive']
          : t.status === 'short'
            ? ['reconcile']
            : []
    const form = useForm({ branch_id: w!.branch_id, quantity: '', reason: '', action: '' })
    function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        const trigger = (e.nativeEvent as SubmitEvent).submitter
        if (form.processing || !(trigger instanceof HTMLButtonElement)) return
        const action = trigger.value
        form.transform((data) => ({ ...data, action }))
        form.post('/admin/transfers/' + t.id, { preserveScroll: true, onSuccess: () => form.reset() })
    }
    const allowed = actions.filter((a) => w!.permissions.includes('transfers.' + a))
    return (
        <article className="panel stack">
            <div className="line">
                <strong>
                    #{t.id} · {t.sku} × {t.quantity} · {t.source} → {t.destination}
                </strong>
                <span className="eyebrow">{t.status}</span>
            </div>
            <p>
                {t.reason} {t.received !== null && <> · {t.received} received</>}{' '}
                {t.resolution && <> · {t.resolution}</>}
            </p>
            {allowed.length > 0 && (
                <form className="stack" onSubmit={submit}>
                    {!outgoing && (
                        <label>
                            {t.status === 'short'
                                ? 'Additional units found (remaining shortage will be written off)'
                                : 'Units received'}
                            <input
                                name="quantity"
                                type="number"
                                required
                                min="0"
                                max={t.quantity - (t.received ?? 0)}
                                value={form.data.quantity}
                                onChange={(e) => form.setData('quantity', e.target.value)}
                            />
                        </label>
                    )}
                    <label>
                        Notes (required to cancel, reject or reconcile)
                        <input
                            name="reason"
                            maxLength={300}
                            value={form.data.reason}
                            onChange={(e) => form.setData('reason', e.target.value)}
                        />
                    </label>
                    <FormFeedback busy={form.processing} errors={form.errors} pending="Updating transfer…" />
                    <div className="actions">
                        {allowed.map((a) => (
                            <button
                                disabled={form.processing}
                                key={a}
                                value={a}
                                className={['cancel', 'reject'].includes(a) ? 'btn danger' : 'btn'}
                            >
                                {a[0].toUpperCase() + a.slice(1)}
                            </button>
                        ))}
                    </div>
                </form>
            )}
        </article>
    )
}

function StockFilter({ q, filter }: Pick<Props, 'q' | 'filter'>) {
    const query = useFilter('/admin/inventory')
    return (
        <form
            className="grid-fields"
            key={q + filter}
            onSubmit={(e) => {
                e.preventDefault()
                query.apply(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>)
            }}
        >
            <label>
                Find a variant
                <input name="q" defaultValue={q} placeholder="Name, SKU, barcode or finish" />
            </label>
            <label>
                View
                <select name="filter" defaultValue={filter}>
                    <option value="all">All variants</option>
                    <option value="available">Available</option>
                    <option value="reserved">Reserved</option>
                    <option value="low">Low stock</option>
                    <option value="archived">Archived</option>
                </select>
            </label>
            <div className="actions">
                <button className="btn" disabled={!!query.pending}>
                    Filter
                </button>
                <Link className="under" href="/admin/inventory">
                    Reset
                </Link>
            </div>
            <FormFeedback busy={!!query.pending} pending="Finding variants…" errors={query.errors} />
        </form>
    )
}

export default function Inventory({
    records,
    suppliers,
    destinations,
    movements,
    transfers,
    q,
    filter,
}: Props) {
    const { workspace: w } = usePage<Shared>().props
    const edit = w!.permissions.includes('inventory.adjust')
    const [selected, select] = useState<{ id: number; transfer: boolean } | null>(null)
    const selectedRow = records.data.find((r) => r.id === selected?.id)
    const supplier = useForm({ name: '', contact: '', branch_id: w!.branch_id })
    return (
        <div className="desk stack">
            <ShopHead title="Inventory" />
            <div className="line">
                <h1>Inventory</h1>
                <div className="actions">
                    {transfers && (
                        <a href="#transfers" className="under">
                            Transfers
                        </a>
                    )}
                    <a href="#movements" className="under">
                        Movements
                    </a>
                </div>
            </div>
            <StockFilter q={q} filter={filter} />
            {edit && (
                <details className="panel">
                    <summary>Suppliers ({suppliers.length})</summary>
                    <form
                        className="grid-fields"
                        onSubmit={(e) => {
                            e.preventDefault()
                            if (supplier.processing) return
                            supplier.post('/admin/suppliers', {
                                preserveScroll: true,
                                onSuccess: () => supplier.reset(),
                            })
                        }}
                    >
                        <label>
                            Supplier name
                            <input
                                name="name"
                                required
                                value={supplier.data.name}
                                onChange={(e) => supplier.setData('name', e.target.value)}
                            />
                        </label>
                        <label>
                            Contact
                            <input
                                name="contact"
                                value={supplier.data.contact}
                                onChange={(e) => supplier.setData('contact', e.target.value)}
                            />
                        </label>
                        <button className="btn secondary" disabled={supplier.processing}>
                            Add supplier
                        </button>
                        <FormFeedback
                            busy={supplier.processing}
                            errors={supplier.errors}
                            pending="Adding supplier…"
                        />
                    </form>
                    {suppliers.map((s) => (
                        <p key={s.id}>
                            {s.name} · {s.contact}
                        </p>
                    ))}
                </details>
            )}
            {selectedRow && (
                <section className="panel">
                    <EditStock
                        key={selectedRow.id + String(selected?.transfer)}
                        transfer={!!selected?.transfer}
                        close={() => select(null)}
                        row={selectedRow}
                        suppliers={suppliers}
                        destinations={destinations}
                    />
                </section>
            )}
            {!records.total ? (
                <p className="panel">No variants match these filters.</p>
            ) : (
                <div className="table-wrap" tabIndex={0} role="region" aria-label="Stock">
                    <table>
                        <thead>
                            <tr>
                                <th>Variant</th>
                                <th>Available</th>
                                <th>Physical</th>
                                <th>Reserved</th>
                                <th>Unavailable</th>
                                <th>Alert at</th>
                                {(edit || destinations.length > 0) && <th>Actions</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {records.data.map((r) => (
                                <tr key={r.id}>
                                    <td>
                                        <strong>{r.name}</strong>
                                        <small>
                                            {r.sku} · {r.finish}
                                            {!r.active && ' · Hidden'}
                                        </small>
                                    </td>
                                    <td className={r.available <= r.threshold ? 'warn' : ''}>
                                        {r.available}
                                    </td>
                                    <td>{r.physical}</td>
                                    <td>{r.reserved}</td>
                                    <td>{r.unavailable}</td>
                                    <td>{r.threshold}</td>
                                    {(edit || destinations.length > 0) && (
                                        <td>
                                            <div className="actions">
                                                {edit && (
                                                    <button
                                                        className="btn secondary"
                                                        onClick={() => {
                                                            select({ id: r.id, transfer: false })
                                                            window.scrollTo(0, 0)
                                                        }}
                                                    >
                                                        <SlidersHorizontal size={15} />
                                                        Adjust
                                                    </button>
                                                )}
                                                {destinations.length > 0 && r.available > 0 && (
                                                    <button
                                                        className="btn secondary"
                                                        onClick={() => {
                                                            select({ id: r.id, transfer: true })
                                                            window.scrollTo(0, 0)
                                                        }}
                                                    >
                                                        <ArrowRightLeft size={15} />
                                                        Transfer
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <Pager page={records} />
            {transfers && (
                <section id="transfers" className="stack">
                    <h2>Transfers</h2>
                    {transfers.total === 0 && <p className="panel muted">No transfers yet.</p>}
                    {transfers.data.map((t) => (
                        <TransferRow key={t.id} t={t} />
                    ))}
                    <Pager page={transfers} />
                </section>
            )}
            <section className="stack" id="movements">
                <h2 className="row">
                    <Boxes /> Movement history
                </h2>
                {movements.total === 0 ? (
                    <p className="panel muted">No movements to display.</p>
                ) : (
                    <div className="table-wrap" tabIndex={0} role="region" aria-label="Movement history">
                        <table>
                            <thead>
                                <tr>
                                    <th>ID · Time</th>
                                    <th>Variant · Current SKU</th>
                                    <th>Movement</th>
                                    <th>Δ Physical</th>
                                    <th>Δ Reserved</th>
                                    <th>Δ Unavailable</th>
                                    <th>Reference</th>
                                    <th>Reason</th>
                                    <th>By</th>
                                </tr>
                            </thead>
                            <tbody>
                                {movements.data.map((m) => (
                                    <tr key={m.id}>
                                        <td>
                                            #{m.id}
                                            <small>{stamp(m.created_at)}</small>
                                        </td>
                                        <td>
                                            #{m.frame_id} · {m.sku}
                                        </td>
                                        <td>
                                            {m.type} · {m.quantity}
                                            {m.correction_id && <small>Corrects #{m.correction_id}</small>}
                                        </td>
                                        <td>{m.physical}</td>
                                        <td>{m.reserved}</td>
                                        <td>{m.unavailable}</td>
                                        <td>
                                            {m.reference}
                                            <small>{m.supplier}</small>
                                        </td>
                                        <td>{m.reason}</td>
                                        <td>{m.actor || 'System'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <Pager page={movements} />
            </section>
        </div>
    )
}
