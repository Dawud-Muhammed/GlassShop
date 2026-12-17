import { Head, Link, usePage } from '@inertiajs/react'
import type { Shared } from '../types'

type State = Shared & {
    discovery: {
        title: string
        canonical: string
        homeIndexable?: boolean
        tags: Record<string, string>
        graph: object
        breadcrumbs: { href: string; label: string }[]
    } | null
}

export function Breadcrumbs() {
    const items = usePage<State>().props.discovery?.breadcrumbs
    if (!items || items.length < 2) return null
    return (
        <nav aria-label="Breadcrumb" className="small muted" style={{ overflowWrap: 'anywhere' }}>
            {items.map(({ href, label }, i) =>
                i === items.length - 1 ? (
                    <span aria-current="page" key={href}>
                        {label}
                    </span>
                ) : (
                    <span key={href}>
                        <Link className="under" href={href}>
                            {label}
                        </Link>
                        <span aria-hidden="true"> / </span>
                    </span>
                ),
            )}
        </nav>
    )
}

export function ShopHead({ title }: { title: string }) {
    const {
        props: { shop, discovery },
        url,
        component,
    } = usePage<State>()
    const tags = { ...(discovery?.tags ?? { robots: 'noindex, nofollow' }) }
    if (component === 'Store' && discovery) {
        const current = new URL(url, location.origin)
        current.hash = ''
        tags.robots =
            discovery.homeIndexable && current.href === discovery.canonical
                ? 'index, follow'
                : 'noindex, follow'
    }
    return (
        <Head title={discovery?.title ?? title + ' · ' + shop.name}>
            <link head-key="icon" rel="icon" href={shop.iconUrl || shop.logoUrl || '/mark.svg'} />
            {discovery && <link head-key="canonical" rel="canonical" href={discovery.canonical} />}
            {Object.entries(tags).map(([key, content]) =>
                /^(og|product):/.test(key) ? (
                    <meta key={key} head-key={key} property={key} content={content} />
                ) : (
                    <meta key={key} head-key={key} name={key} content={content} />
                ),
            )}
            {discovery && (
                <script head-key="schema" type="application/ld+json">
                    {JSON.stringify(discovery.graph).replaceAll('<', '\\u003c')}
                </script>
            )}
        </Head>
    )
}
