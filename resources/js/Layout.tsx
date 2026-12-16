import { Link, usePage } from '@inertiajs/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
    ArrowUpRight,
    Bell,
    CheckCircle2,
    LogOut,
    MapPin,
    Search,
    ShoppingCart,
    UserRound,
    X,
} from 'lucide-react'
import { BranchPicker, DeskNav } from './components/DeskNav'
import { CartDrawer } from './components/CartDrawer'
import { ShopMark } from './components/ShopMark'
import { CartDrawerProvider, useCartDrawer } from './context/CartDrawerContext'
import { copy } from './copy'
import type { Shared } from './types'

function Logo() {
    const { shop } = usePage<Shared>().props
    return (
        <Link className="logo" href="/" aria-label={`${shop.name} home`}>
            <ShopMark logoUrl={shop.logoUrl} />
            <span className={shop.name.length > 16 ? 'logo__long' : ''}>{shop.name}</span>
        </Link>
    )
}

function LayoutInner({ children }: { children: ReactNode }) {
    const {
        props: {
            auth: { user },
            success,
            shop,
            workspace,
            unread,
            errors,
        },
        component,
        url,
    } = usePage<Shared>()
    const { bagCount, setOpen } = useCartDrawer()
    const navRef = useRef<HTMLDialogElement>(null)
    const [toast, setToast] = useState('')
    const [scrolled, setScrolled] = useState(() => window.scrollY > 48)
    const home = component === 'Store'

    useEffect(() => {
        navRef.current?.close()
        setToast(success || '')
        const timer = window.setTimeout(() => setToast(''), 4200)
        return () => window.clearTimeout(timer)
    }, [url, success])

    useEffect(() => {
        if (!home) return
        const sync = () => setScrolled(window.scrollY > 48)
        sync()
        window.addEventListener('scroll', sync, { passive: true })
        return () => window.removeEventListener('scroll', sync)
    }, [home])

    const inDesk = !!workspace && url.startsWith('/admin')
    const updates = !!user && (!workspace || workspace.permissions.includes('notifications.view'))
    const categories = (
        <>
            <Link href="/?kind=optical#collection">{copy.navEyeglasses}</Link>
            <Link href="/?kind=sun#collection">{copy.navSunglasses}</Link>
            <Link href="/#fit">{copy.navFitGuide}</Link>
        </>
    )

    const accountLinks = (
        <>
            {user && user.role !== 'customer' && (
                <Link href="/admin">
                    {copy.navShopDesk} <ArrowUpRight size={18} />
                </Link>
            )}
            {!workspace && (
                <Link href={user ? '/orders' : '/login'}>{user ? copy.navMyOrders : copy.navSignIn}</Link>
            )}
            {user && <Link href="/account">Profile &amp; security</Link>}
            {updates && <Link href="/notifications">Notifications ({unread})</Link>}
            {user ? (
                <Link as="button" method="post" href="/logout">
                    <LogOut size={17} /> {copy.navSignOut}
                </Link>
            ) : (
                <Link href="/register">Create account</Link>
            )}
        </>
    )

    return (
        <>
            <a className="skip" href="#main">
                {copy.skipToContent}
            </a>
            <header
                className={`site-header${home ? ' site-header--home' : ''}${home && !scrolled ? ' site-header--clear' : ''}`}
                data-surface="ink"
            >
                <div className="nav">
                    <Logo />
                    <nav className="nav-actions" aria-label="Navigation">
                        {inDesk && <BranchPicker />}
                        {updates && (
                            <Link
                                className="luma-icon-btn bag-link"
                                href="/notifications"
                                aria-label={`Notifications, ${unread} unread`}
                            >
                                <Bell />
                                {unread > 0 && <b>{unread}</b>}
                            </Link>
                        )}
                        {!inDesk && (
                            <Link
                                className="luma-icon-btn"
                                aria-label={copy.navSearch}
                                href="/?search=1#collection"
                                onClick={(event) => {
                                    if (!home || event.ctrlKey || event.metaKey || event.shiftKey) return
                                    event.preventDefault()
                                    document.getElementById('collection')?.scrollIntoView()
                                    document.getElementById('frame-search')?.focus({ preventScroll: true })
                                }}
                            >
                                <Search />
                            </Link>
                        )}
                        <button
                            type="button"
                            className="luma-icon-btn"
                            aria-label="Account and navigation"
                            aria-haspopup="dialog"
                            onClick={() => navRef.current?.showModal()}
                        >
                            <UserRound />
                        </button>
                        {!inDesk && (
                            <button
                                type="button"
                                className="luma-icon-btn bag-link"
                                onClick={() => setOpen(true)}
                                aria-label={`${copy.navBag}, ${bagCount}`}
                                aria-haspopup="dialog"
                            >
                                <ShoppingCart />
                                {bagCount > 0 && <b className="tabular">{bagCount}</b>}
                            </button>
                        )}
                    </nav>
                </div>
            </header>

            <dialog
                className="side-menu"
                ref={navRef}
                aria-label="Account and navigation"
                onClick={(e) => {
                    if (e.target === navRef.current) navRef.current.close()
                }}
            >
                <div>
                    <div className="side-menu__head">
                        <h2>{user ? user.name : 'Account'}</h2>
                        <button
                            type="button"
                            className="luma-icon-btn"
                            aria-label={copy.navCloseMenu}
                            onClick={() => navRef.current?.close()}
                        >
                            <X size={22} />
                        </button>
                    </div>
                    <nav onClick={() => navRef.current?.close()}>
                        {accountLinks}
                        <hr />
                        {categories}
                        <Link href="/bag">
                            {copy.navBag} ({bagCount})
                        </Link>
                    </nav>
                </div>
            </dialog>

            {toast && component !== 'Checkout' && component !== 'Orders' && (
                <div role="status" className="toast" data-surface="ink">
                    <CheckCircle2 size={20} />
                    <span>{toast}</span>
                    <button type="button" aria-label="Dismiss" onClick={() => setToast('')}>
                        <X size={16} />
                    </button>
                </div>
            )}

            {inDesk && <DeskNav />}
            <main id="main" className={inDesk ? 'work-surface' : undefined}>
                {inDesk && Object.keys(errors).length > 0 && (
                    <div className="wrap desk-errors" role="alert">
                        {[...new Set(Object.values(errors))].map((e, i) => (
                            <p key={i}>{e}</p>
                        ))}
                    </div>
                )}
                {children}
            </main>
            <CartDrawer />

            <footer className="site-footer" data-surface="ink">
                <div className="wrap footer-grid">
                    <div>
                        <Logo />
                    </div>
                    <nav aria-label="Browse">
                        {categories}
                        <Link href="/about">About</Link>
                        <Link href="/contact">Contact</Link>
                        <Link href="/policies">Shop policies</Link>
                    </nav>
                    <nav aria-label="Account">
                        {accountLinks}
                        {!user && (
                            <Link className="small" href="/staff/login">
                                Staff sign-in
                            </Link>
                        )}
                    </nav>
                    <div className="footer-meta">
                        <span className="row">
                            <MapPin size={17} />
                            {shop.addresses || copy.locationBahirDar}
                        </span>
                        <p>{shop.hours || copy.footerHours}</p>
                        {shop.contacts && <p>{shop.contacts}</p>}
                        {shop.socials?.map((link) => (
                            <a key={link} href={link} target="_blank" rel="noreferrer">
                                {new URL(link).hostname}
                            </a>
                        ))}
                    </div>
                </div>
            </footer>
        </>
    )
}

export default function Layout({ children }: { children: ReactNode }) {
    return (
        <CartDrawerProvider>
            <LayoutInner>{children}</LayoutInner>
        </CartDrawerProvider>
    )
}
