import { Link } from '@inertiajs/react'
import { useState } from 'react'
import { FormFeedback } from '../components/ui/FormFeedback'
import { useFilter } from '../components/ui/useFilter'
import { Download } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { Pager, type Page } from '../components/DeskNav'
import { money, stamp } from '../types'

type Row = Record<string, number | string | null>
type Report = {
    types: Record<string, string>
    type: string
    filters: Record<string, string>
    amounts: string[]
    totals: Record<string, number>
    summaries: Row[]
    canExport: boolean
    dated: boolean
    branches: { id: number; name: string }[]
    records: Page<Record<string, number | string | null>>
}
const labels: Record<string, string> = { variant_id: 'Variant ID', current_sku: 'Current SKU', sku: 'SKU' }
const label = (key: string) => labels[key] ?? key.replaceAll('_', ' ').replace(/^./, (s) => s.toUpperCase())
function ReportFilters({ types, type, filters, amounts, canExport, dated, branches, records }: Report) {
    const [requested, setRequested] = useState(false)
    const filter = useFilter('/admin/reports')
    const params = new URLSearchParams({ type })
    Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value)
    })
    const weekParams = new URLSearchParams(params)
    for (const field of ['from', 'to', 'today']) weekParams.delete(field)
    weekParams.set('week', '1')
    return (
        <>
            <div className="line">
                <h1>Reports</h1>
                {canExport && records.total > 0 && !filter.pending && (
                    <a
                        href={'/admin/reports/export?' + params}
                        className="btn"
                        onClick={() => setRequested(true)}
                    >
                        <Download size={16} />
                        Export CSV
                    </a>
                )}
            </div>
            {requested && (
                <p role="status">CSV requested for the displayed results. Check your browser’s downloads.</p>
            )}
            <form
                key={params.toString()}
                className="panel stack"
                onSubmit={(e) => {
                    e.preventDefault()
                    filter.apply(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>)
                }}
            >
                <div className="grid-fields">
                    <label>
                        Report
                        <select
                            name="type"
                            value={filter.pending?.type ?? type}
                            onChange={(e) => filter.apply({ type: e.target.value })}
                        >
                            {Object.entries(types).map(([key, name]) => (
                                <option value={key} key={key}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {branches.length > 1 && (
                        <label>
                            Branch
                            <select name="branch" defaultValue={filters.branch || ''}>
                                <option value="">All permitted branches</option>
                                {branches.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {dated && (
                        <>
                            <label>
                                From (branch date)
                                <input type="date" name="from" defaultValue={filters.from} />
                            </label>
                            <label>
                                Through (branch date)
                                <input type="date" name="to" defaultValue={filters.to} />
                            </label>
                        </>
                    )}
                    {amounts.length > 0 && type !== 'valuation' && (
                        <label>
                            Currency
                            <input
                                name="currency"
                                pattern="[A-Z]{3}"
                                maxLength={3}
                                placeholder="All currencies"
                                defaultValue={filters.currency}
                            />
                        </label>
                    )}
                    {type === 'orders' && (
                        <label>
                            Stage
                            <select name="status" defaultValue={filters.status || ''}>
                                <option value="">Any stage</option>
                                {[
                                    'requested',
                                    'accepted',
                                    'confirmed',
                                    'preparing',
                                    'ready',
                                    'completed',
                                    'rejected',
                                    'cancelled',
                                    'expired',
                                ].map((s) => (
                                    <option key={s} value={s}>
                                        {label(s)}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <label>
                        Search
                        <input name="q" maxLength={100} defaultValue={filters.q} />
                    </label>
                </div>
                <div className="actions">
                    <button className="btn" disabled={!!filter.pending}>
                        Apply filters
                    </button>
                    {dated && (
                        <Link href={'/admin/reports?' + weekParams} className="btn secondary">
                            This week
                        </Link>
                    )}
                    <Link className="btn secondary" href={'/admin/reports?type=' + type}>
                        Clear
                    </Link>
                </div>
                <FormFeedback busy={!!filter.pending} pending="Updating report…" errors={filter.errors} />
            </form>
        </>
    )
}

export default function Reports(props: Report) {
    const { types, type, filters, amounts, totals, summaries, dated, records } = props
    const columns = Object.keys(records.data[0] || {}).filter((k) => !['currency', 'precision'].includes(k))
    const format = (key: string, value: number | string | null, row: Row) => {
        if (value === null) return '—'
        if (amounts.includes(key))
            return money(value, { currency: String(row.currency), precision: Number(row.precision) })
        if (['time', 'verified_at'].includes(key))
            return stamp(String(value), { time_zone: String(row.time_zone) })
        return String(value)
    }
    const metrics: Row[] = summaries.length ? summaries : [totals]
    return (
        <div className="desk stack">
            <ShopHead title={types[type]} />
            <ReportFilters {...props} />
            <div className="line">
                <h2>{types[type]}</h2>
                <strong>
                    {records.total} {records.total === 1 ? 'record' : 'records'}
                </strong>
            </div>
            {Number(filters.week) === 1 && (
                <p className="muted">
                    This business week at each branch, using the configured start of the week.
                </p>
            )}
            {Number(filters.today) === 1 && (
                <p className="order-note">
                    Today's activity at each branch, using its local time. Apply a date range to change this
                    view.
                </p>
            )}
            {!dated && (
                <p className="muted">
                    Current stock snapshot. Use Stock movements for a date range.{' '}
                    {type === 'valuation' &&
                        'Totals use physical units at current cost. Items with unknown cost are excluded.'}
                </p>
            )}
            {type === 'products' && (
                <p className="muted">Product revenue at handover, excluding extra charges and refunds.</p>
            )}
            <div className="metric-grid">
                {metrics.flatMap((row) =>
                    Object.entries(row)
                        .filter(([key]) => !['currency', 'precision'].includes(key))
                        .map(([key, value]) => (
                            <div key={String(row.currency) + row.precision + key} className="panel">
                                <span className="muted">
                                    {label(key)}{' '}
                                    {summaries.length > 1 && !amounts.includes(key) && row.currency}
                                </span>
                                <h3>{format(key, value, row)}</h3>
                            </div>
                        )),
                )}
            </div>
            {records.data.length === 0 ? (
                <p className="panel">No matching records.</p>
            ) : (
                <div className="table-wrap" tabIndex={0} role="region" aria-label={types[type]}>
                    <table>
                        <thead>
                            <tr>
                                {columns.map((k) => (
                                    <th scope="col" key={k}>
                                        {label(k)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {records.data.map((r, i) => (
                                <tr key={i}>
                                    {columns.map((k) => (
                                        <td key={k}>
                                            {['prior', 'changes'].includes(k) ? (
                                                <details>
                                                    <summary>Inspect</summary>
                                                    <code
                                                        style={{
                                                            display: 'block',
                                                            minWidth: 210,
                                                            overflowWrap: 'anywhere',
                                                        }}
                                                    >
                                                        {String(r[k])}
                                                    </code>
                                                </details>
                                            ) : (
                                                format(k, r[k], r)
                                            )}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <Pager page={records} />
        </div>
    )
}
