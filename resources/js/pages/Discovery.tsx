import { Link, useForm, usePage } from '@inertiajs/react'
import { ArrowUpRight, Globe, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ShopHead } from '../components/ShopHead'
import type { Shared } from '../types'
import '../../css/discovery.css'

type Snippet = { title?: string | null; description?: string | null; hidden?: boolean }
type Page = {
    id: string
    heading: string
    path: string
    canonical: string
    fallbackTitle: string
    fallbackDescription: string
    edit: string | null
    photo: { src: string; alt: string } | null
    hidden: boolean
}
const choices = {
    search: 'Allow public indexing',
    google: 'Googlebot',
    bing: 'Bingbot',
    openai: 'OAI-SearchBot',
    training: 'Allow GPTBot for model training',
}
const ids = {
    googleVerification: 'Google site verification',
    bingVerification: 'Bing verification',
    analytics: 'Google Analytics measurement ID',
}
type Settings = Record<keyof typeof choices, boolean> &
    Partial<Record<keyof typeof ids, string | null>> & {
        suffix: string | null
        description: string | null
        faq: { question: string; answer: string }[]
        redirects: { from: string; target: string }[]
        overrides: Record<string, Snippet>
    }
type Props = {
    pages: Page[]
    issues: { id: string; label: string; problem: string; href: string | null }[]
    restore: boolean
    history: {
        revision: number
        restorable: boolean
        id: number
        name: string
        at: string
        action: string
        reason: string
    }[]
    aliases: Record<string, string>
    settings: Settings
    published: Settings
    revision: number
    draft: boolean
    live: boolean
    origin: string
}

export default function Discovery({
    pages,
    settings,
    published,
    issues,
    history,
    restore,
    aliases,
    revision,
    draft,
    live,
    origin,
}: Props) {
    const { workspace, shop } = usePage<Shared>().props
    const can = (key: string) => workspace!.permissions.includes(key)
    const edit = can('seo.manage')
    const [selection, select] = useState('home')
    const [filter, setFilter] = useState('')
    const [review, setReview] = useState(false)
    const restoreForm = useForm({
        branch_id: workspace!.branch_id!,
        revision,
        reason: '',
        target: null as number | null,
    })
    const form = useForm({
        ...settings,
        overrides: { ...settings.overrides },
        branch_id: workspace!.branch_id!,
        revision,
        reason: '',
    })
    const { data, setData, processing } = form
    const current = pages.find((page) => page.id === selection) ?? pages[0]
    const override = data.overrides[current.id] || {}
    const setMeta = (change: Snippet) =>
        setData('overrides', { ...data.overrides, [current.id]: { ...override, ...change } })
    const title = override.title || current.heading + ' · ' + (data.suffix || shop.name)
    const description =
        override.description || (current.id === 'home' && data.description) || current.fallbackDescription
    const indexable = live && published.search
    const keys = Object.keys(settings) as (keyof Settings)[]
    const diff = keys.filter((k) =>
        k === 'overrides'
            ? JSON.stringify(data.overrides) !== JSON.stringify({ ...published.overrides })
            : JSON.stringify(data[k]) !== JSON.stringify(published[k]),
    )
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') || 'draft'
        if (action === 'publish' && !review) {
            setReview(true)
            return
        }
        form.transform((values) => ({ ...values, action }))
        form.post('/admin/discovery', {
            preserveScroll: true,
            preserveState: 'errors',
        })
    }
    return (
        <div className="desk stack discovery">
            <ShopHead title="SEO & Discoverability" />
            <div className="actions">
                <h1>SEO &amp; Discoverability</h1>
                <span className="eyebrow">
                    {draft ? 'Private draft' : 'Published settings'} · Revision {revision}
                </span>
            </div>
            <section className="panel stack">
                <div className="actions">
                    <Globe />
                    <h2>{indexable ? 'Indexing enabled' : 'Indexing off'}</h2>
                </div>
                <p>
                    {origin} · {pages.filter((page) => !page.hidden).length} eligible pages · {issues.length}{' '}
                    checks need attention
                </p>
                <p className="muted">
                    {live
                        ? 'Search visibility follows the published controls below.'
                        : 'The public sitemap stays empty outside a completed production installation with a matching HTTPS domain.'}{' '}
                    DNS, certificate, crawler access and search engine verification require external checks.
                </p>
                <div className="actions">
                    <a className="under" href="/admin/discovery/sitemap" target="_blank" rel="noreferrer">
                        Preview sitemap <ArrowUpRight size={16} />
                    </a>
                    <a className="under" href="/sitemap.xml" target="_blank" rel="noreferrer">
                        Public sitemap
                    </a>
                    <a className="under" href="/robots.txt" target="_blank" rel="noreferrer">
                        Crawler rules
                    </a>
                    {can('settings.view') && (
                        <Link className="under" href="/admin/settings">
                            Domain &amp; business details
                        </Link>
                    )}
                </div>
            </section>
            <details className="panel">
                <summary>Published page health ({issues.length})</summary>
                <p className="muted">
                    Checks cover titles, descriptions, canonical paths, media, redirects and product data in
                    this installation. External links and search performance are unverified.
                </p>
                <ul className="health-list">
                    {issues.map((issue, i) => (
                        <li key={i}>
                            <div>
                                <strong>{issue.label}</strong>
                                <p>{issue.problem}</p>
                            </div>
                            {issue.href ? (
                                <a className="under" href={issue.href}>
                                    Review
                                </a>
                            ) : (
                                <a className="under" href="#snippets" onClick={() => select(issue.id)}>
                                    Page details
                                </a>
                            )}
                        </li>
                    ))}
                </ul>
            </details>
            <form className="stack" onSubmit={submit} onChange={() => setReview(false)}>
                <fieldset className="panel stack" disabled={!edit}>
                    <h2>Search defaults</h2>
                    <div className="grid-fields">
                        <label>
                            Title suffix
                            <input
                                maxLength={80}
                                placeholder={shop.name}
                                value={data.suffix || ''}
                                onChange={(e) => setData('suffix', e.target.value)}
                            />
                        </label>
                        <label>
                            Homepage description
                            <textarea
                                rows={2}
                                maxLength={240}
                                value={data.description || ''}
                                placeholder="Use the shop introduction"
                                onChange={(e) => setData('description', e.target.value)}
                            />
                        </label>
                    </div>
                    <div className="actions">
                        {(Object.keys(choices) as (keyof typeof choices)[]).map((key) => (
                            <label key={key}>
                                <input
                                    type="checkbox"
                                    checked={data[key]}
                                    onChange={(e) => setData(key, e.target.checked)}
                                />
                                {choices[key]}
                            </label>
                        ))}
                    </div>
                    <p className="muted">
                        Google, Bing and OpenAI search also require public indexing. Model training is
                        independent. Crawler preferences are requests to the listed bots.
                    </p>
                </fieldset>
                <section className="panel stack" id="snippets">
                    <h2>Page &amp; product previews</h2>
                    <div className="grid-fields">
                        <label>
                            Search titles and paths
                            <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} />
                        </label>
                        <label>
                            Page, product or branch
                            <select value={current.id} onChange={(e) => select(e.target.value)}>
                                {pages
                                    .filter(
                                        (page) =>
                                            page.id === current.id ||
                                            (page.heading + page.path)
                                                .toLowerCase()
                                                .includes(filter.toLowerCase()),
                                    )
                                    .map((page) => (
                                        <option key={page.id} value={page.id}>
                                            {page.heading} · {page.path}
                                        </option>
                                    ))}
                            </select>
                        </label>
                    </div>
                    <div className="actions">
                        <a className="under" href={current.path} target="_blank" rel="noreferrer">
                            Open published page <ArrowUpRight size={16} />
                        </a>
                        {current.edit && (
                            <a className="under" href={current.edit} target="_blank" rel="noreferrer">
                                Edit source details
                            </a>
                        )}
                    </div>
                    <div className="discovery-columns">
                        <fieldset className="stack" disabled={!edit}>
                            <legend>Overrides</legend>
                            <label>
                                Search and social title
                                <input
                                    maxLength={120}
                                    placeholder={current.fallbackTitle}
                                    value={override.title || ''}
                                    onChange={(e) => setMeta({ title: e.target.value })}
                                />
                            </label>
                            <label>
                                Description
                                <textarea
                                    rows={4}
                                    maxLength={240}
                                    value={override.description || ''}
                                    placeholder={current.fallbackDescription}
                                    onChange={(e) => setMeta({ description: e.target.value })}
                                />
                            </label>
                            <label>
                                <input
                                    type="checkbox"
                                    checked={!!override.hidden}
                                    onChange={(e) => setMeta({ hidden: e.target.checked })}
                                />
                                Exclude from indexing and sitemap
                            </label>
                            <button
                                className="btn secondary"
                                type="button"
                                onClick={() => {
                                    const next = { ...data.overrides }
                                    delete next[current.id]
                                    setData('overrides', next)
                                    setReview(false)
                                }}
                            >
                                Reset to defaults
                            </button>
                        </fieldset>
                        <div className="stack">
                            <div className="search-preview">
                                <span className="row small">
                                    <Search size={16} />
                                    Search preview
                                </span>
                                <p className="small muted">{current.canonical}</p>
                                <strong>{title}</strong>
                                <p>{description}</p>
                            </div>
                            <div className="social-preview">
                                {current.photo && <img src={current.photo.src} alt={current.photo.alt} />}
                                <div>
                                    <span className="small muted">Social preview · {origin}</span>
                                    <h3>{title}</h3>
                                    <p>{description}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
                <details className="panel">
                    <summary>Public questions and answers ({data.faq.length})</summary>
                    <fieldset disabled={!edit} className="stack">
                        {data.faq.map((item, i) => (
                            <div className="stack" key={i}>
                                <label>
                                    Question {i + 1}
                                    <input
                                        required
                                        maxLength={180}
                                        value={item.question}
                                        onChange={(e) =>
                                            setData(
                                                'faq',
                                                data.faq.map((x, j) =>
                                                    i === j ? { ...x, question: e.target.value } : x,
                                                ),
                                            )
                                        }
                                    />
                                </label>
                                <label>
                                    Answer
                                    <textarea
                                        required
                                        rows={3}
                                        maxLength={2000}
                                        value={item.answer}
                                        onChange={(e) =>
                                            setData(
                                                'faq',
                                                data.faq.map((x, j) =>
                                                    i === j ? { ...x, answer: e.target.value } : x,
                                                ),
                                            )
                                        }
                                    />
                                </label>
                                <button
                                    className="btn secondary"
                                    type="button"
                                    disabled={data.faq.length < 2}
                                    onClick={() => {
                                        setData(
                                            'faq',
                                            data.faq.filter((_, j) => i !== j),
                                        )
                                        setReview(false)
                                    }}
                                >
                                    Remove question {i + 1}
                                </button>
                            </div>
                        ))}
                        <button
                            className="btn secondary"
                            type="button"
                            onClick={() => {
                                setData('faq', [...data.faq, { question: '', answer: '' }])
                                setReview(false)
                            }}
                        >
                            Add question
                        </button>
                    </fieldset>
                </details>
                <details className="panel" id="redirects">
                    <summary>Permanent redirects</summary>
                    <p>
                        Old product slugs follow their original product automatically. An explicit redirect
                        takes priority for a retired URL. Use a former shop path such as /winter or
                        /products/old-name.
                    </p>
                    {Object.entries(aliases).map(([from, id]) => (
                        <p key={from}>
                            {from} → {pages.find((page) => page.id === id)?.path || 'Unpublished'}
                        </p>
                    ))}
                    <fieldset className="stack" disabled={!edit}>
                        {data.redirects.map((row, i) => (
                            <div className="grid-fields" key={i}>
                                <label>
                                    Old path
                                    <input
                                        required
                                        maxLength={255}
                                        value={row.from}
                                        onChange={(e) =>
                                            setData(
                                                'redirects',
                                                data.redirects.map((x, j) =>
                                                    i === j ? { ...x, from: e.target.value } : x,
                                                ),
                                            )
                                        }
                                    />
                                </label>
                                <label>
                                    Target
                                    <select
                                        value={row.target}
                                        onChange={(e) =>
                                            setData(
                                                'redirects',
                                                data.redirects.map((x, j) =>
                                                    i === j ? { ...x, target: e.target.value } : x,
                                                ),
                                            )
                                        }
                                    >
                                        {!pages.some((page) => page.id === row.target) && (
                                            <option value={row.target}>Unpublished</option>
                                        )}
                                        {pages.map((page) => (
                                            <option value={page.id} key={page.id}>
                                                {page.path}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <button
                                    type="button"
                                    className="btn secondary"
                                    onClick={() => {
                                        setData(
                                            'redirects',
                                            data.redirects.filter((_, j) => j !== i),
                                        )
                                        setReview(false)
                                    }}
                                >
                                    Remove redirect
                                </button>
                            </div>
                        ))}
                        <button
                            type="button"
                            className="btn secondary"
                            onClick={() => {
                                setData('redirects', [...data.redirects, { from: '', target: 'home' }])
                                setReview(false)
                            }}
                        >
                            Add redirect
                        </button>
                    </fieldset>
                </details>
                {can('analytics.manage') && (
                    <details className="panel">
                        <summary>Verification &amp; analytics</summary>
                        <fieldset disabled={!edit} className="grid-fields">
                            {(Object.keys(ids) as (keyof typeof ids)[]).map((key) => (
                                <label key={key}>
                                    {ids[key]}
                                    <input
                                        maxLength={128}
                                        value={data[key] || ''}
                                        onChange={(e) => setData(key, e.target.value)}
                                    />
                                </label>
                            ))}
                        </fieldset>
                        <p className="muted">
                            Verification tags appear on the production homepage. Analytics is disconnected.
                            Saving an ID stores it for integration without loading trackers or sharing
                            customer data.
                        </p>
                    </details>
                )}
                {edit && (
                    <section className="panel stack">
                        <h2>Review changes</h2>
                        <p>
                            {diff.length
                                ? 'Changed fields · ' + diff.join(', ')
                                : 'Matches published settings'}
                        </p>
                        <label>
                            Reason for change
                            <input
                                required
                                maxLength={240}
                                value={data.reason}
                                onChange={(e) => setData('reason', e.target.value)}
                            />
                        </label>
                        {review && (
                            <p role="status">
                                Confirm the preview and crawler choices above. Publishing applies changes
                                across all branches.
                            </p>
                        )}
                        <div className="actions">
                            <button className="btn secondary" value="draft" disabled={processing}>
                                Save draft
                            </button>
                            {can('seo.publish') && (
                                <button className="btn" value="publish" disabled={processing}>
                                    {review ? 'Confirm publication' : 'Review publication'}
                                </button>
                            )}
                        </div>
                    </section>
                )}
            </form>
            {can('audit.view') && (
                <section className="panel stack">
                    <h2>Publishing history</h2>
                    {!history.length && <p>No discovery changes have been recorded in this branch.</p>}
                    {history.map((item) => (
                        <div key={item.id}>
                            <strong>
                                {
                                    (
                                        {
                                            'seo.publish': 'Published',
                                            'seo.draft': 'Draft saved',
                                            'seo.restore': 'Restored to draft',
                                            'seo.discard': 'Draft discarded',
                                        } as Record<string, string>
                                    )[item.action]
                                }{' '}
                                · Revision {item.revision} · {item.name} · {item.at}
                            </strong>
                            <p>{item.reason}</p>
                            {item.restorable && !draft && (
                                <button
                                    className="btn secondary"
                                    type="button"
                                    onClick={() => restoreForm.setData('target', item.revision)}
                                >
                                    Review restoration of revision {item.revision}
                                </button>
                            )}
                        </div>
                    ))}
                    {restore && (draft || restoreForm.data.target !== null) && (
                        <form
                            className="stack"
                            onSubmit={(event) => {
                                event.preventDefault()
                                if (
                                    form.isDirty &&
                                    !window.confirm('This will replace your unsaved edits. Continue?')
                                )
                                    return
                                restoreForm.transform((values) => ({
                                    ...values,
                                    action: draft ? 'discard' : 'restore',
                                }))
                                restoreForm.post('/admin/discovery/history', { preserveState: 'errors' })
                            }}
                        >
                            <p>
                                {draft
                                    ? 'Discarding the current draft removes its unpublished changes.'
                                    : 'Revision ' +
                                      restoreForm.data.target +
                                      ' will become a new private draft. Current verification and analytics identifiers will be kept.'}
                            </p>
                            <label>
                                Reason for {draft ? 'discarding' : 'restoring'}
                                <input
                                    required
                                    maxLength={240}
                                    value={restoreForm.data.reason}
                                    onChange={(e) => restoreForm.setData('reason', e.target.value)}
                                />
                            </label>
                            <div className="actions">
                                <button
                                    className={'btn' + (draft ? ' danger' : '')}
                                    disabled={restoreForm.processing}
                                >
                                    {draft ? 'Discard draft' : 'Restore to draft'}
                                </button>
                                {!draft && (
                                    <button
                                        className="btn secondary"
                                        type="button"
                                        onClick={() => restoreForm.reset()}
                                    >
                                        Cancel
                                    </button>
                                )}
                            </div>
                        </form>
                    )}
                </section>
            )}
        </div>
    )
}
