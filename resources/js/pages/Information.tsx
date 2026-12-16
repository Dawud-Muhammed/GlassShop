import { Link, usePage } from '@inertiajs/react'
import { ShopHead } from '../components/ShopHead'
import { copy } from '../copy'
import type { Shared } from '../types'
import '../../css/catalog.css'

export default function Information({ section }: { section: 'about' | 'contact' | 'policies' }) {
    const { shop } = usePage<Shared>().props
    const title = { about: 'About ' + shop.name, contact: 'Contact us', policies: 'Shop policies' }[section]
    const defaults = {
        about: 'Explore optical frames and sunglasses, check measurements and request a pair at your preferred branch.',
        policies:
            'Review the final quote before paying. You can request a cancellation or refund from your order page. Please contact the shop for eligibility and return terms.',
        contact: 'Visit the shop during opening hours for help with fit and frame selection.',
    }
    return (
        <div className="desk stack catalog-information">
            <ShopHead title={title} />
            <h1>{title}</h1>
            <section className="panel stack">
                <p>{shop[section] || defaults[section]}</p>
                {section === 'policies' && (
                    <>
                        {shop.pickup && (
                            <>
                                <h2>Pickup</h2>
                                <p>{shop.pickup}</p>
                            </>
                        )}
                        {shop.delivery_enabled && shop.delivery && (
                            <>
                                <h2>Delivery</h2>
                                <p>{shop.delivery}</p>
                            </>
                        )}
                    </>
                )}
                {section === 'contact' && (
                    <>
                        <h2>{shop.name}</h2>
                        <p>{shop.addresses || copy.locationBahirDar}</p>
                        <p>{shop.hours || copy.footerHours}</p>
                        <p>{shop.contacts}</p>
                        {shop.socials.map((url) => (
                            <a className="under" href={url} rel="noreferrer" key={url}>
                                {url}
                            </a>
                        ))}
                    </>
                )}
                <div className="actions">
                    {section !== 'contact' && (
                        <Link className="btn secondary" href="/contact">
                            Contact us
                        </Link>
                    )}
                    <Link className="btn" href="/#collection">
                        Shop frames
                    </Link>
                </div>
            </section>
        </div>
    )
}
