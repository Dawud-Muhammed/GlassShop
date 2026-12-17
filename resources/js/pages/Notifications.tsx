import { stamp } from '../types'
import { Link, router, usePage } from '@inertiajs/react'
import { Bell } from 'lucide-react'
import { Pager, type Page } from '../components/DeskNav'
import { ShopHead } from '../components/ShopHead'
import type { Shared } from '../types'
type Notice = { id: string; message: string; url: string; read_at: string | null; created_at: string }

export default function Notifications({ records }: { records: Page<Notice> }) {
    const { unread, workspace } = usePage<Shared>().props
    return (
        <div className="desk stack">
            <ShopHead title="Notifications" />
            <Link className="under" href={workspace ? '/admin' : '/orders'}>
                {workspace ? 'Shop desk' : 'My orders'}
            </Link>
            <div className="line">
                <h1>Notifications</h1>
                {unread > 0 && (
                    <button
                        className="btn secondary"
                        onClick={() =>
                            router.post('/notifications/read', { branch_id: workspace?.branch_id })
                        }
                    >
                        Mark all as read ({unread})
                    </button>
                )}
            </div>
            {!records.total && <p className="panel muted">No updates yet.</p>}
            {records.data.map((n) => (
                <article key={n.id} className="panel line">
                    <div>
                        <p className="row">
                            {!n.read_at && <Bell size={16} aria-label="Unread" />}
                            {n.message}
                        </p>
                        <p className="small muted">{stamp(n.created_at)}</p>
                    </div>
                    <div className="actions">
                        {!n.read_at && (
                            <button
                                className="btn secondary"
                                onClick={() =>
                                    router.post(
                                        '/notifications/read',
                                        { id: n.id, branch_id: workspace?.branch_id },
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                Mark read
                            </button>
                        )}
                        <Link className="btn" href={n.url}>
                            Open
                        </Link>
                    </div>
                </article>
            ))}
            <Pager page={records} />
        </div>
    )
}
