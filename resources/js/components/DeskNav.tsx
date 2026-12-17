import { useRef } from 'react'
import { Link, router, usePage } from '@inertiajs/react'
import {
    BarChart3,
    Boxes,
    Building2,
    CreditCard,
    Glasses,
    LayoutGrid,
    Settings,
    Search,
    History,
    Menu,
    X,
    ChevronRight,
    UserRound,
    ShoppingBag,
    Users,
} from 'lucide-react'
import { DeskSearch } from './admin/DeskSearch'
import type { Shared } from '../types'

export function BranchPicker() {
    const { workspace: w, auth } = usePage<Shared>().props
    if (!w) return null
    const selected = w.branches.find((b) => b.id === w.branch_id)
    return (
        <div className="branch-picker">
            <Building2 size={17} />
            {w.switchable ? (
                <select
                    aria-label="Working branch"
                    value={w.branch_id || 'all'}
                    onChange={(e) =>
                        router.post('/admin/switch', { branch_id: e.target.value }, { preserveState: false })
                    }
                >
                    {w.combined && (
                        <option value="all">
                            {auth.user?.role === 'owner' ? 'All branches' : 'Combined reports'}
                        </option>
                    )}
                    {w.branches.map((b) => (
                        <option value={b.id} key={b.id}>
                            {b.name}
                        </option>
                    ))}
                </select>
            ) : (
                <strong>{selected?.name || 'No active branch'}</strong>
            )}
        </div>
    )
}

export function DeskNav({
    searchOpen,
    showSearch,
}: {
    searchOpen: boolean
    showSearch: (visible: boolean) => void
}) {
    const drawer = useRef<HTMLDialogElement>(null)
    const {
        props: { workspace: w, auth },
        url,
    } = usePage<Shared>()
    if (!w) return null
    const can = (...keys: string[]) => keys.some((key) => w.permissions.includes(key))
    const links = [
        { path: '', label: 'Overview', Icon: LayoutGrid, show: true },
        { path: '/orders', label: 'Orders', Icon: ShoppingBag, show: can('orders.view') },
        { path: '/customers', label: 'Customers', Icon: UserRound, show: can('customers.view') },
        { path: '/activity', label: 'Activity', Icon: History, show: can('audit.view') },
        { path: '/inventory', label: 'Stock', Icon: Boxes, show: can('inventory.view') },
        { path: '/catalog', label: 'Catalogue', Icon: Glasses, show: can('products.view') },
        {
            path: '/access',
            label: 'Team & branches',
            Icon: Users,
            show: can('staff.view', 'roles.view', 'branches.view'),
        },
        { path: '/reports', label: 'Reports', Icon: BarChart3, show: w.reports },
        {
            path: '/payments',
            label: 'Payment methods',
            Icon: CreditCard,
            show: !!w.branch_id && auth.user?.role === 'owner',
        },
        { path: '/discovery', label: 'SEO & Discoverability', Icon: Search, show: can('seo.view') },
        { path: '/settings', label: 'Settings', Icon: Settings, show: can('settings.view') },
    ]
    const allowed = links.filter((l) => l.show)
    const storageKey = ['desk', auth.user?.id, w.branch_id, ...w.permissions].join('-')
    const route = url.split(/[?#]/)[0]
    const current = allowed.find((l) => '/admin' + l.path === route)?.label
    const navigation = (
        <nav className="desk-tabs" aria-label="Shop desk">
            {allowed.map(({ path, label, Icon }) => (
                <Link
                    key={label}
                    href={'/admin' + path}
                    aria-current={label === current ? 'page' : undefined}
                    onClick={() => drawer.current?.close()}
                >
                    <Icon size={17} aria-hidden />
                    {label}
                </Link>
            ))}
        </nav>
    )
    return (
        <aside className="desk-rail">
            <div className="desk-tools">
                <button
                    className="luma-icon-btn desk-menu"
                    type="button"
                    aria-label="Open shop desk navigation"
                    aria-haspopup="dialog"
                    onClick={() => drawer.current?.showModal()}
                >
                    <Menu />
                </button>
                <nav className="desk-path" aria-label="Breadcrumb">
                    <Link href="/admin">Desk</Link>
                    {current && (
                        <>
                            <ChevronRight size={16} aria-hidden />
                            <span aria-current="page">{current}</span>
                        </>
                    )}
                </nav>
                <DeskSearch
                    visible={searchOpen}
                    setVisible={showSearch}
                    key={storageKey}
                    storageKey={storageKey}
                    links={allowed.map((l) => ({ name: l.label, url: '/admin' + l.path }))}
                    current={url}
                />
            </div>
            {navigation}
            <dialog
                ref={drawer}
                className="side-menu desk-drawer"
                aria-label="Shop desk navigation"
                onClick={(e) => {
                    if (e.target === drawer.current) drawer.current.close()
                }}
            >
                <div>
                    <div className="side-menu__head">
                        <h2>Shop desk</h2>
                        <button
                            type="button"
                            className="luma-icon-btn"
                            aria-label="Close navigation"
                            onClick={() => drawer.current?.close()}
                        >
                            <X />
                        </button>
                    </div>
                    {navigation}
                </div>
            </dialog>
        </aside>
    )
}

export type Page<T> = {
    data: T[]
    total: number
    current_page: number
    last_page: number
    prev_page_url: string | null
    next_page_url: string | null
}
export function Pager({ page }: { page: Omit<Page<unknown>, 'data'> }) {
    if (page.last_page < 2) return null
    return (
        <nav className="actions small" aria-label="Pages">
            {page.prev_page_url && (
                <Link preserveScroll className="btn secondary" href={page.prev_page_url}>
                    Previous
                </Link>
            )}
            <span>
                {page.current_page} of {page.last_page} · {page.total} records
            </span>
            {page.next_page_url && (
                <Link preserveScroll className="btn secondary" href={page.next_page_url}>
                    Next
                </Link>
            )}
        </nav>
    )
}
