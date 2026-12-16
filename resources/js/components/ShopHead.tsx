import { Head, usePage } from '@inertiajs/react'
import type { Shared } from '../types'

export function ShopHead({ title }: { title: string }) {
    const { shop } = usePage<Shared>().props
    return (
        <Head title={`${title} · ${shop.name}`}>
            <link head-key="icon" rel="icon" href={shop.iconUrl || shop.logoUrl || '/mark.svg'} />
            <meta
                head-key="description"
                name="description"
                content={`Explore ${shop.name} frames, compare fit and request pickup or delivery.`}
            />
        </Head>
    )
}
