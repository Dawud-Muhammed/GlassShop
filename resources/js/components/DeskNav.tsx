import { Link, router, usePage } from '@inertiajs/react'
import {
    BarChart3,
    Boxes,
    Building2,
    CreditCard,
    Glasses,
    LayoutGrid,
    Settings,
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

export function DeskNav() {
    const {
        props: { workspace: w, auth },
        url,
    } = usePage<Shared>()
    if (!w) return null
    const can = (...keys: string[]) => keys.some((key) => w.permissions.includes(key))
    const links = [
        { path: '', label: 'Overview', Icon: LayoutGrid, show: true },
        { path: '/orders', label: 'Orders', Icon: ShoppingBag, show: can('orders.view') },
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
        { path: '/settings', label: 'Settings', Icon: Settings, show: can('settings.view') },
    ]
    const allowed = links.filter((l) => l.show)
    const storageKey = ['desk', auth.user?.id, w.branch_id, ...w.permissions].join('-')
    return (
        <nav className="desk-tabs" aria-label="Shop desk">
            <DeskSearch
                key={storageKey}
                storageKey={storageKey}
                links={allowed.map((l) => ({ name: l.label, url: '/admin' + l.path }))}
                current={url}
            />
            {allowed.map(({ path, label, Icon }) => (
                <Link
                    key={label}
                    href={'/admin' + path}
                    aria-current={url.split('?')[0] === '/admin' + path ? 'page' : undefined}
                >
                    <Icon size={17} />
                    {label}
                </Link>
            ))}
        </nav>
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
