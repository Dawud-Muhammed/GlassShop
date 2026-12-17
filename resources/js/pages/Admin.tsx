import { Link, usePage } from '@inertiajs/react'
import { ArrowUpRight, Store, ArrowRight, Boxes, ChartNoAxesCombined, Inbox } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { money, type Shared } from '../types'

type Denomination = { currency: string; precision: number }
type Card = Denomination & { label: string; value: number; url: string; money: boolean }
type Column = {
    status: string
    label: string
    count: number
    orders: (Denomination & { number: string; total: number; fulfillment: string })[]
}
type Branch = Denomination & {
    branch: string
    handovers: number
    gross: number
    refunded: number
    net: number
}

export default function Admin({
    cards,
    today,
    summary,
    board,
}: {
    board: Column[]
    cards: Card[]
    today: string
    summary: Branch[]
}) {
    const { workspace, auth } = usePage<Shared>().props
    const branch = workspace?.branches.find((b) => b.id === workspace.branch_id)?.name
    const groups = [
        { label: 'Needs review', Icon: Inbox, items: cards.filter((c) => c.url.startsWith('/admin/orders')) },
        { label: 'Inventory', Icon: Boxes, items: cards.filter((c) => c.url.startsWith('/admin/inventory')) },
        {
            label: 'Performance',
            Icon: ChartNoAxesCombined,
            items: cards.filter((c) => c.url.startsWith('/admin/reports')),
        },
    ].filter((group) => group.items.length > 0)
    return (
        <div className="desk stack">
            <ShopHead title="Shop desk" />
            <div className="line">
                <div>
                    <span className="eyebrow">
                        <Store size={16} /> {auth.user?.role === 'owner' ? 'Owner' : 'Staff'} · {today}
                    </span>
                    <h1>{branch || 'Combined reports'}</h1>
                </div>
                <Link href="/account" className="under">
                    {auth.user?.name}
                </Link>
            </div>
            {board.length > 0 && (
                <section className="panel stack">
                    <div className="line">
                        <h2>Order board</h2>
                        <Link className="under" href="/admin/orders">
                            All orders <ArrowRight size={16} />
                        </Link>
                    </div>
                    <div className="stage-board" tabIndex={0} role="region" aria-label="Order board">
                        {board.map((col) => (
                            <section key={col.status}>
                                <Link className="stage-heading" href={'/admin/orders?status=' + col.status}>
                                    <span>{col.label}</span>
                                    <strong>{col.count}</strong>
                                </Link>
                                {col.orders.map((o) => (
                                    <Link
                                        className="stage-order"
                                        key={o.number}
                                        href={'/admin/orders?q=' + encodeURIComponent(o.number)}
                                    >
                                        <strong>{o.number}</strong>
                                        <span>{money(o.total, o)}</span>
                                        <small>
                                            {o.fulfillment === 'pickup' ? 'Pickup' : 'Delivery handover'}
                                        </small>
                                    </Link>
                                ))}
                                {col.count > col.orders.length && (
                                    <Link className="small under" href={'/admin/orders?status=' + col.status}>
                                        View all {col.count}
                                    </Link>
                                )}
                            </section>
                        ))}
                    </div>
                </section>
            )}
            {groups.map(({ label, Icon, items }, index) => (
                <section className="stack" key={label}>
                    <h2 className="row">
                        <Icon size={21} />
                        {label}
                    </h2>
                    <div className="metric-grid">
                        {items.map((card, i) => (
                            <Link
                                key={card.url}
                                className={'panel metric' + (i === 0 && index === 0 ? ' primary' : '')}
                                href={card.url}
                            >
                                <span className="line">
                                    {card.label}
                                    <ArrowUpRight size={18} />
                                </span>
                                <strong>{card.money ? money(card.value, card) : card.value}</strong>
                            </Link>
                        ))}
                    </div>
                </section>
            ))}
            {cards.length === 0 && !board.length && (
                <p className="panel">No dashboard metrics are available for your current permissions.</p>
            )}
            {summary.length > 0 && (
                <section className="panel stack">
                    <div className="line">
                        <h2>Completed sales by branch</h2>
                        <Link href="/admin/reports?type=branches" className="under">
                            Full report
                        </Link>
                    </div>
                    <div className="table-wrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>Branch</th>
                                    <th>Handovers</th>
                                    <th>Gross</th>
                                    <th>Refunded</th>
                                    <th>Net</th>
                                </tr>
                            </thead>
                            <tbody>
                                {summary.map((b, i) => (
                                    <tr key={i}>
                                        <td>{b.branch}</td>
                                        <td>{b.handovers}</td>
                                        <td>{money(b.gross, b)}</td>
                                        <td>{money(b.refunded, b)}</td>
                                        <td>{money(b.net, b)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
        </div>
    )
}
