import { ShopHead as Head } from '../components/ShopHead'
import { Link, usePage } from '@inertiajs/react'
import { ArrowLeft, MapPin, ShoppingCart } from 'lucide-react'
import { BagLines, BagTotal } from '../components/CartDrawer'
import { useCartDrawer } from '../context/CartDrawerContext'
import { copy } from '../copy'
import type { BagItem, Shared } from '../types'

export default function Bag({ items }: { items: BagItem[] }) {
    const { errors } = usePage<Shared>().props
    const { bagMap, bagCount } = useCartDrawer()
    const entries = items
        .map(({ frame }) => ({ frame, id: frame.id, quantity: bagMap[frame.id] }))
        .filter(({ quantity }) => quantity > 0)

    return (
        <section className="wrap slab purchase-page bag-page">
            <Head title={copy.navBag} />
            <h1>
                {copy.navBag} <span className="bag-count tabular">{bagCount}</span>
            </h1>

            {(errors.bag || errors.quantity) && (
                <div role="alert" className="luma-alert luma-alert--err">
                    {errors.bag || errors.quantity}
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
                        <div className="row small">
                            <MapPin size={17} /> Choose a branch at checkout
                        </div>
                        <BagTotal entries={entries} />
                    </aside>
                </div>
            )}
        </section>
    )
}
