import { Link, router } from '@inertiajs/react'
import type { Listing } from '../catalog'
import { ProductCard } from '../components/ProductCard'
import { ShopHead } from '../components/ShopHead'

export default function Saved({ frames, retired }: { frames: Listing[]; retired: number[] }) {
    return (
        <section className="wrap slab stack">
            <ShopHead title="Saved items" />
            <h1>Saved items</h1>
            {frames.length === 0 && (
                <p>Tap the heart on a product to save the selected color and size here.</p>
            )}
            <Link href="/#collection" className="under">
                Browse the collection
            </Link>
            <div className="editorial-grid">
                {frames.map((frame) => (
                    <ProductCard key={frame.id} variants={[frame]} compact />
                ))}
            </div>
            {retired.map((id) => (
                <p key={id}>
                    This item is no longer offered.{' '}
                    <button className="under" onClick={() => router.put('/saved/' + id, { saved: false })}>
                        Remove from saved items
                    </button>
                </p>
            ))}
        </section>
    )
}
