import { Link, usePage } from '@inertiajs/react'
import { useLayoutEffect, useEffect, useRef, useState, type ReactNode } from 'react'
import {
    ArrowUpRight,
    Bell,
    CheckCircle2,
    LogOut,
    MapPin,
    Search,
    ShoppingBag,
    UserRound,
    X,
} from 'lucide-react'
import { CartDrawer } from './components/CartDrawer'
import { ShopMark } from './components/ShopMark'
import { CartDrawerProvider, useCartDrawer } from './context/CartDrawerContext'
import { copy } from './copy'
import { setRegion, type Shared } from './types'

// Cache module code only. Permission checks and branch data come from each page.
type WorkspaceTools = typeof import('./components/DeskNav')
let loaded: WorkspaceTools | undefined
export async function loadWorkspace() {
    loaded ??= await import('./components/DeskNav')
    return loaded
}

function useWorkspace(active: boolean) {
    const [tools, setTools] = useState(() => loaded)
    const [failed, setFailed] = useState(false)
    useEffect(() => {
        if (!active || tools) return
        let cancelled = false
        loadWorkspace()
            .then((value) => {
                if (!cancelled) setTools(value)
            })
            .catch(() => {
                if (!cancelled) setFailed(true)
            })
        return () => {
            cancelled = true
        }
    }, [active, tools])
    return { tools, failed }
}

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
            saved,
            errors,
        },
        component,
        url,
    } = usePage<Shared>()
    const { bagCount, setOpen } = useCartDrawer()
    const navRef = useRef<HTMLDialogElement>(null)
    const [toast, setToast] = useState('')
    const [scrolled, setScrolled] = useState(() => window.scrollY > 48)
    setRegion(shop)
    useEffect(() => {
        const tokens = document.documentElement.style
        tokens.setProperty('--cobalt', shop.primary)
        tokens.setProperty('--rose', shop.accent)
        if (shop.primary !== '#101dc4')
            tokens.setProperty('--cobalt-dark', 'color-mix(in srgb,var(--cobalt),black 18%)')
        else tokens.removeProperty('--cobalt-dark')
        if (shop.accent !== '#cc0b40')
            tokens.setProperty('--rose-dark', 'color-mix(in srgb,var(--rose),black 15%)')
        else tokens.removeProperty('--rose-dark')
        if (shop.typography === 'DM Sans') tokens.removeProperty('--font-sans')
        else
            tokens.setProperty(
                '--font-sans',
                shop.typography === 'Georgia' ? 'Georgia, serif' : 'system-ui, sans-serif',
            )
    }, [shop])
    const home = component === 'Store'

    useEffect(() => {
        navRef.current?.close()
        setToast(success || '')
        if (!success) return
        const timer = window.setTimeout(() => setToast(''), 4200)
        return () => window.clearTimeout(timer)
    }, [url, success])

    useEffect(() => {
        if (!home) return
        let last: boolean | undefined
        const sync = () => {
            const next = window.scrollY > 48
            if (next !== last) setScrolled(next)
            last = next
        }
        sync()
        window.addEventListener('scroll', sync, { passive: true })
        return () => window.removeEventListener('scroll', sync)
    }, [home])

    const inDesk = !!workspace && url.startsWith('/admin')
    const { tools, failed } = useWorkspace(inDesk)
    const [searchOpen, showSearch] = useState(false)
    // Listen before the lazy workspace tools mount so the first shortcut is kept.
    useLayoutEffect(() => {
        if (!inDesk) return
        const keydown = (event: KeyboardEvent) => {
            if (
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === 'k' &&
                !document.querySelector('dialog[open]')
            ) {
                event.preventDefault()
                showSearch(true)
            }
        }
        document.addEventListener('keydown', keydown)
        return () => document.removeEventListener('keydown', keydown)
    }, [inDesk])
    const updates = !!user && (!workspace || workspace.permissions.includes('notifications.view'))
    const categories = (
        <>
            <Link href="/?kind=optical#collection">{copy.navEyeglasses}</Link>
            <Link href="/?kind=sun#collection">{copy.navSunglasses}</Link>
            <Link href="/frames">Browse all frames</Link>
            <Link href="/collections">Collections</Link>
        </>
    )
    const services = (
        <>
            <Link href="/branches">Branches</Link>
            <Link href="/sizing">Measurements</Link>
            <Link href="/services">Services</Link>
            <Link href="/faq">Frequently asked questions</Link>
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
            <Link href="/saved">Saved items ({saved.length})</Link>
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

    const header = ['site-header']
    if (home) {
        header.push('site-header--home')
        if (!shop.heroUrl) header.push('wrap')
        if (!scrolled) header.push('site-header--clear')
    }

    return (
        <>
            <a className="skip" href="#main">
                {copy.skipToContent}
            </a>
            <header className={header.join(' ')}>
                <div className="nav">
                    <Logo />
                    <nav className="nav-actions" aria-label="Navigation">
                        {inDesk && (tools ? <tools.BranchPicker /> : <span className="branch-picker" />)}
                        {updates && (
                            <Link
                                className="luma-icon-btn bag-link"
                                href="/notifications"
                                title="Notifications"
                                aria-label={`Notifications, ${unread} unread`}
                            >
                                <Bell />
                                {unread > 0 && <b>{unread}</b>}
                            </Link>
                        )}
                        {!inDesk && (
                            <Link
                                className="luma-icon-btn"
                                title={copy.navSearch}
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
                            title={user?.name || 'Account'}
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
                                title={copy.navBag}
                                aria-label={`${copy.navBag}, ${bagCount}`}
                                aria-haspopup="dialog"
                            >
                                <ShoppingBag />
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
                        {services}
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

            <div className={inDesk ? 'workspace' : 'page-content'}>
                {inDesk &&
                    (tools ? (
                        <tools.DeskNav searchOpen={searchOpen} showSearch={showSearch} />
                    ) : (
                        <div className="desk-rail" role="status">
                            {failed ? (
                                <a className="under" href={url}>
                                    Reload workspace navigation
                                </a>
                            ) : (
                                'Loading navigation…'
                            )}
                        </div>
                    ))}
                <main id="main" className={inDesk ? 'work-surface' : undefined}>
                    {inDesk &&
                        user?.role === 'owner' &&
                        shop.setup_pending &&
                        component !== 'ShopSettings' && (
                            <div className="wrap setup-note">
                                <Link href="/admin/settings">
                                    Your storefront is private. Continue business setup →
                                </Link>
                            </div>
                        )}
                    {inDesk && Object.keys(errors).length > 0 && (
                        <div className="wrap desk-errors" role="alert">
                            {[...new Set(Object.values(errors))].map((e, i) => (
                                <p key={i}>{e}</p>
                            ))}
                        </div>
                    )}
                    {children}
                </main>
            </div>
            <CartDrawer />

            <footer className={home ? 'site-footer wrap' : 'site-footer'}>
                <div className="wrap footer-grid">
                    <div className="footer-meta">
                        <Logo />
                        {shop.footer && <p>{shop.footer}</p>}
                        {shop.addresses && (
                            <span className="row">
                                <MapPin size={17} />
                                {shop.addresses}
                            </span>
                        )}
                        {shop.hours && <p>{shop.hours}</p>}
                        {shop.contacts && <p>{shop.contacts}</p>}
                        {shop.socials?.map((link) => (
                            <a key={link} href={link} target="_blank" rel="noreferrer">
                                {new URL(link).hostname}
                            </a>
                        ))}
                    </div>
                    <nav aria-label="Browse">
                        <h2>Shop</h2>
                        {categories}
                    </nav>
                    <nav aria-label="Information" className="footer-info">
                        <h2>Services</h2>
                        {services}
                        <Link href="/about">About</Link>
                        <Link href="/contact">Contact</Link>
                        <Link href="/policies">Shop policies</Link>
                    </nav>
                    <nav aria-label="Account">
                        <h2>Account</h2>
                        {accountLinks}
                        {!user && (
                            <Link className="small" href="/staff/login">
                                Staff sign-in
                            </Link>
                        )}
                    </nav>
                </div>
            </footer>
        </>
    )
}

export default function Layout({ children }: { children: ReactNode }) {
    const { auth } = usePage<Shared>().props
    return (
        <CartDrawerProvider key={auth.user?.id ?? 'guest'}>
            <LayoutInner>{children}</LayoutInner>
        </CartDrawerProvider>
    )
}
