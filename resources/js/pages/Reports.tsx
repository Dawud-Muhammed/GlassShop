import { Link, router } from '@inertiajs/react'
import { Download } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { Pager, type Page } from '../components/DeskNav'
import { money } from '../types'

type Report = {
    types: Record<string, string>
    type: string
    filters: Record<string, string>
    amounts: string[]
    totals: Record<string, number>
    canExport: boolean
    dated: boolean
    branches: { id: number; name: string }[]
    records: Page<Record<string, number | string | null>>
}
const label = (key: string) => key.replaceAll('_', ' ').replace(/^./, (s) => s.toUpperCase())
export default function Reports({
    types,
    type,
    filters,
    amounts,
    totals,
    canExport,
    dated,
    branches,
    records,
}: Report) {
    const columns = Object.keys(records.data[0] || {})
    const format = (key: string, value: number | string | null) =>
        value === null ? '—' : amounts.includes(key) ? money(Number(value)) : String(value)
    const params = new URLSearchParams({ type })
    Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value)
    })
    return (
        <div className="desk stack">
            <ShopHead title={types[type]} />
            <div className="line">
                <h1>Reports</h1>
                {canExport && records.total > 0 && (
                    <a href={'/admin/reports/export?' + params} className="btn">
                        <Download size={16} />
                        Export CSV
                    </a>
                )}
            </div>
            <form
                key={params.toString()}
                className="panel stack"
                onSubmit={(e) => {
                    e.preventDefault()
                    router.get(
                        '/admin/reports',
                        Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>,
                    )
                }}
            >
                <div className="grid-fields">
                    <label>
                        Report
                        <select
                            name="type"
                            value={type}
                            onChange={(e) => router.get('/admin/reports', { type: e.target.value })}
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
                                From (EAT)
                                <input type="date" name="from" defaultValue={filters.from} />
                            </label>
                            <label>
                                Through (EAT)
                                <input type="date" name="to" defaultValue={filters.to} />
                            </label>
                        </>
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
                    <button className="btn">Apply filters</button>
                    <Link className="btn secondary" href={'/admin/reports?type=' + type}>
                        Clear
                    </Link>
                </div>
            </form>
            <div className="line">
                <h2>{types[type]}</h2>
                <strong>{records.total} records</strong>
            </div>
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
                {Object.entries(totals).map(([key, value]) => (
                    <div key={key} className="panel">
                        <span className="muted">{label(key)}</span>
                        <h3>{format(key, value)}</h3>
                    </div>
                ))}
            </div>
            {records.data.length === 0 ? (
                <p className="panel">No matching records.</p>
            ) : (
                <div className="table-wrap" tabIndex={0} role="region" aria-label={types[type]}>
                    <table>
                        <thead>
                            <tr>
                                {columns.map((k) => (
                                    <th key={k}>{label(k)}</th>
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
                                                format(k, r[k])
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
