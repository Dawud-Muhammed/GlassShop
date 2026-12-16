import { Link } from '@inertiajs/react'
import { Bookmark, Command, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Modal } from '../ui/Primitives'

type Shortcut = { name: string; url: string }

export function DeskSearch({
    links,
    current,
    storageKey,
}: {
    links: Shortcut[]
    current: string
    storageKey: string
}) {
    const [visible, setVisible] = useState(false)
    const [term, setTerm] = useState('')
    const [views, setViews] = useState<Shortcut[]>(() => {
        try {
            const saved = JSON.parse(sessionStorage.getItem(storageKey) || '[]')
            return Array.isArray(saved)
                ? saved.filter((v) => typeof v?.name === 'string' && typeof v?.url === 'string')
                : []
        } catch {
            return []
        }
    })
    useEffect(() => {
        const keydown = (event: KeyboardEvent) => {
            if (
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === 'k' &&
                !document.querySelector('dialog[open]')
            ) {
                event.preventDefault()
                setVisible(true)
            }
        }
        document.addEventListener('keydown', keydown)
        return () => document.removeEventListener('keydown', keydown)
    }, [])
    const update = (next: Shortcut[]) => {
        setViews(next)
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(next))
        } catch {
            /* In-memory bookmarks remain available. */
        }
    }
    const match = (s: Shortcut) => s.name.toLowerCase().includes(term.trim().toLowerCase())
    const available = views.filter((saved) => links.some((l) => l.url === saved.url.split('?')[0]))
    const canSave =
        current.includes('?') &&
        links.some((l) => l.url === current.split('?')[0]) &&
        !available.some((v) => v.url === current)
    const close = () => {
        setVisible(false)
        setTerm('')
    }
    return (
        <>
            <button
                className="desk-search"
                type="button"
                aria-label="Quick navigation and saved views"
                aria-keyshortcuts="Control+k Meta+k"
                onClick={() => setVisible(true)}
            >
                <Command size={16} /> K
            </button>
            {visible && (
                <Modal title="Quick navigation" onClose={close}>
                    <div className="desk stack desk-commands">
                        <label>
                            Find a page or saved view
                            <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} />
                        </label>
                        {links.filter(match).map((l) => (
                            <Link key={l.url} className="row" href={l.url} onClick={close}>
                                <Search size={16} />
                                {l.name}
                            </Link>
                        ))}
                        {available.filter(match).map((v) => (
                            <div className="line" key={v.url}>
                                <Link className="row" href={v.url} onClick={close}>
                                    <Bookmark size={16} />
                                    {v.name}
                                </Link>
                                <button
                                    type="button"
                                    className="luma-icon-btn"
                                    aria-label={'Remove ' + v.name}
                                    onClick={() => update(views.filter((s) => s.url !== v.url))}
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        ))}
                        {![...links, ...available].some(match) && <p className="muted">No matching pages.</p>}
                        {canSave && (
                            <form
                                className="stack"
                                onSubmit={(e) => {
                                    e.preventDefault()
                                    const name = String(new FormData(e.currentTarget).get('name')).trim()
                                    if (name) {
                                        update([{ name, url: current }, ...views].slice(0, 20))
                                        setTerm('')
                                    }
                                }}
                            >
                                <label>
                                    Save this filtered view for this tab
                                    <input name="name" required maxLength={50} placeholder="View name" />
                                </label>
                                <button className="btn secondary">Save view</button>
                            </form>
                        )}
                    </div>
                </Modal>
            )}
        </>
    )
}
