import { ShopHead as Head } from '../components/ShopHead'
import { Link, router, usePage } from '@inertiajs/react'
import { ArrowLeft, MapPin, ShoppingCart } from 'lucide-react'
import { BagLines, BagTotal } from '../components/CartDrawer'
import { useCartDrawer } from '../context/CartDrawerContext'
import { copy } from '../copy'
import type { BagItem, Shared } from '../types'

export default function Bag({
    items,
    branches,
}: {
    items: BagItem[]
    branches: { id: number; name: string }[]
}) {
    const { errors, preferredBranch } = usePage<Shared>().props
    const { bagMap, bagCount, busyIds } = useCartDrawer()
    const entries = items
        .map(({ frame, variants }) => ({ frame, variants, id: frame.id, quantity: bagMap[frame.id] }))
        .filter(({ quantity }) => quantity > 0)

    return (
        <section className="wrap slab purchase-page bag-page">
            <Head title={copy.navBag} />
            <h1>
                {copy.navBag} <span className="bag-count tabular">{bagCount}</span>
            </h1>

            {(errors.bag || errors.quantity || errors.branch_id) && (
                <div role="alert" className="luma-alert luma-alert--err">
                    {errors.bag || errors.quantity || errors.branch_id}
                </div>
            )}

            {entries.length === 0 ? (
                <div className="empty-panel">
                    <ShoppingCart size={36} strokeWidth={1.7} />
                    <h2>{copy.bagEmptyTitle}</h2>
                    <p className="muted measure">{copy.bagEmptyBody}</p>
                    <div className="row">
                        <Link className="luma-btn luma-btn--primary" href="/?kind=optical#collection">
                            {copy.navEyeglasses}
                        </Link>
                        <Link className="luma-btn luma-btn--secondary" href="/?kind=sun#collection">
                            {copy.navSunglasses}
                        </Link>
                    </div>
                </div>
            ) : (
                <div className="split-layout">
                    <div className="bag-items">
                        <BagLines entries={entries} />
                        <Link href="/#collection" className="back-link">
                            <ArrowLeft size={17} /> {copy.bagContinue}
                        </Link>
                    </div>
                    <aside className="summary-card">
                        <h2>Order summary</h2>
                        <label className="stack">
                            <span className="row small">
                                <MapPin size={17} /> Preferred pickup branch
                            </span>
                            <select
                                className="bag-branch"
                                disabled={Object.values(busyIds).some(Boolean)}
                                value={preferredBranch || ''}
                                onChange={(e) =>
                                    router.put(
                                        '/bag-branch',
                                        { branch_id: e.target.value },
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                <option value="">Choose at checkout</option>
                                {branches.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                            <span className="small muted">
                                Availability for the full bag is checked at checkout.
                            </span>
                        </label>
                        <BagTotal entries={entries} />
                    </aside>
                </div>
            )}
        </section>
    )
}
