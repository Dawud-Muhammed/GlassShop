import { Link, usePage } from '@inertiajs/react'
import { ArrowRight, Clock, MapPin, Phone } from 'lucide-react'
import { Breadcrumbs, ShopHead } from '../components/ShopHead'
import { ProductCard } from '../components/ProductCard'
import type { Listing } from '../catalog'
import { money, type Shared } from '../types'
import '../../css/discovery.css'

type Branch = {
    id: number
    name: string
    phone: string | null
    address: string | null
    hours: string | null
    pickup: boolean
}
type Guide = {
    id: string
    path: string
    heading: string
    intro: string
    details?: Record<string, string>
    branches?: Branch[]
    collections?: Record<string, string>
    questions?: { question: string; answer: string }[]
    options?: { id: string; label: string; amount: number }[]
    page?: number
    last?: number
}

export default function Information({ guide, frames }: { guide: Guide; frames: Listing[] }) {
    const { shop } = usePage<Shared>().props
    const groups = new Map<number, Listing[]>()
    for (const frame of frames) {
        if (!groups.has(frame.product.id)) groups.set(frame.product.id, [])
        groups.get(frame.product.id)!.push(frame)
    }
    const href = (page: number) => guide.path + (page > 1 ? '?page=' + page : '')
    return (
        <div className="desk stack guide">
            <ShopHead title={guide.heading} />
            <Breadcrumbs />
            <header className="stack guide-cover">
                <h1>{guide.heading}</h1>
                {!guide.id.startsWith('branch-') && <p className="measure">{guide.intro}</p>}
            </header>
            {guide.id === 'sizing' && (
                <section className="panel stack">
                    <h2>Reading a frame code</h2>
                    <div className="metric-grid">
                        {['Lens width', 'Bridge width', 'Temple length'].map((text, index) => (
                            <div className="size-example stack" key={text}>
                                <strong>{[51, 18, 145][index]} mm</strong>
                                <span>{text}</span>
                            </div>
                        ))}
                    </div>
                    <p>Example of the three numbers printed inside a temple, 51–18–145.</p>
                </section>
            )}
            {guide.branches && (
                <div className="guide-grid">
                    {guide.branches.map((branch) => (
                        <section className="panel stack" key={branch.id}>
                            <h2>{branch.name}</h2>
                            {branch.address && (
                                <p className="row">
                                    <MapPin size={19} /> {branch.address}
                                </p>
                            )}
                            {branch.hours && (
                                <p className="row">
                                    <Clock size={19} /> {branch.hours}
                                </p>
                            )}
                            {branch.phone && (
                                <a className="under" href={'tel:' + branch.phone.replace(/[^+0-9]/g, '')}>
                                    <Phone size={18} /> {branch.phone}
                                </a>
                            )}
                            <strong>{branch.pickup ? 'Pickup available' : 'Pickup unavailable'}</strong>
                            {guide.id !== 'branch-' + branch.id && (
                                <Link className="under" href={'/branches/' + branch.id}>
                                    Visit {branch.name} <ArrowRight size={16} />
                                </Link>
                            )}
                        </section>
                    ))}
                    {!guide.branches.length && <p>Contact the shop for branch availability.</p>}
                </div>
            )}
            <div className="guide-grid">
                {Object.entries(guide.details ?? {}).map(([heading, text]) => (
                    <section className="panel stack" key={heading}>
                        <h2>{heading}</h2>
                        <p>{text}</p>
                    </section>
                ))}
                {Object.entries(guide.collections ?? {}).map(([slug, name]) => (
                    <Link className="panel line" href={'/collections/' + slug} key={slug}>
                        <h2>{name}</h2>
                        <ArrowRight />
                    </Link>
                ))}
            </div>
            {guide.collections && !Object.keys(guide.collections).length && (
                <p>There are no published collections yet. Browse all frames to compare individual styles.</p>
            )}
            {guide.questions?.map(({ question, answer }) => (
                <details className="panel" key={question}>
                    <summary>{question}</summary>
                    <p>{answer}</p>
                </details>
            ))}
            {guide.options && guide.options.length > 0 && (
                <section className="panel stack">
                    <h2>Lens options</h2>
                    <p>
                        These are adjustments to the listed price. The branch will confirm compatibility and
                        the final quote.
                    </p>
                    {guide.options.map(({ id, label, amount }) => (
                        <div className="line" key={id}>
                            <span>{label}</span>
                            <strong>{amount ? money(amount) : 'No adjustment'}</strong>
                        </div>
                    ))}
                </section>
            )}
            {guide.id === 'contact' &&
                shop.socials.map((url) => (
                    <a className="under" href={url} rel="noreferrer" key={url}>
                        {url}
                    </a>
                ))}
            {guide.page && (
                <>
                    <div className="guide-grid">
                        {Array.from(groups, ([id, variants]) => (
                            <ProductCard key={id} variants={variants} compact />
                        ))}
                    </div>
                    {!frames.length && <p>No models are published right now.</p>}
                    <nav className="actions" aria-label="Pages">
                        {guide.page > 1 && (
                            <Link className="btn secondary" rel="prev" href={href(guide.page - 1)}>
                                Previous
                            </Link>
                        )}
                        <span>
                            Page {guide.page} of {guide.last}
                        </span>
                        {guide.last && guide.last > guide.page && (
                            <Link className="btn secondary" rel="next" href={href(guide.page + 1)}>
                                Next
                            </Link>
                        )}
                    </nav>
                </>
            )}
            <nav className="actions" aria-label="Continue browsing">
                <Link className="btn" href="/#collection">
                    Shop frames
                </Link>
                {guide.id !== 'branches' && (
                    <Link className="btn secondary" href="/branches">
                        Our branches
                    </Link>
                )}
                {guide.id !== 'contact' && (
                    <Link className="btn secondary" href="/contact">
                        Contact us
                    </Link>
                )}
                {guide.id !== 'policies' && (
                    <Link className="btn secondary" href="/policies">
                        Shop policies
                    </Link>
                )}
            </nav>
        </div>
    )
}
