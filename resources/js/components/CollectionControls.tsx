import { Search, SlidersHorizontal, X, ChevronDown } from 'lucide-react'
import { useRef, useState, useSyncExternalStore } from 'react'
import { CollectionTabs } from '../glass/CollectionTabs'
import { type Filters, emptyFilters, type Facet, type catalogue } from '../collection'
import { copy } from '../copy'
import { Modal, Button } from './ui/Primitives'

type Props = {
    filters: Filters
    index: ReturnType<typeof catalogue>
    count: number
    change: (next: Filters, typing?: boolean) => void
    promotion: string
    collections: string[]
    delivery: boolean
}
const kinds: [Filters['kind'], string][] = [
    ['all', copy.kindAll],
    ['optical', copy.kindOptical],
    ['sun', copy.kindSun],
]

function Fields({
    facets,
    filters,
    change,
}: {
    facets: Facet[]
    filters: Filters
    change: (next: Filters) => void
}) {
    return (
        <div className="filter-facets">
            {facets.map(({ key, name, label, values }) => (
                <label key={key} className="glass-select">
                    <span className="sr">{name}</span>
                    <select
                        aria-label={name}
                        name={key}
                        value={filters[key]}
                        title={values.find(([id]) => id === filters[key])?.[1] || name}
                        onChange={(e) => change({ ...filters, [key]: e.target.value })}
                    >
                        <option value="">{label}</option>
                        {values.map(([id, text]) => (
                            <option key={id} value={id}>
                                {text}
                            </option>
                        ))}
                    </select>
                    <ChevronDown aria-hidden size={17} />
                </label>
            ))}
        </div>
    )
}

function subscribe(listener: () => void) {
    const media = window.matchMedia('(max-width: 540px)')
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
}
export function CollectionControls({
    filters,
    index,
    count,
    change,
    collections,
    promotion,
    delivery,
}: Props) {
    const [draft, setDraft] = useState<Filters | null>(null)
    const shortHint = useSyncExternalStore(
        subscribe,
        () => matchMedia('(max-width: 540px)').matches,
        () => false,
    )
    const field = useRef<HTMLInputElement>(null)
    const { kind, collection, q } = filters
    const chips = Object.entries(filters).flatMap(([key, value]) => {
        if (!value || (key === 'kind' && value === 'all')) return []
        const facet = index.facets.find((x) => x.key === key)
        const text =
            key === 'kind'
                ? kinds.find(([k]) => k === kind)?.[1]
                : facet?.values.find(([id]) => id === value)?.[1] || value
        return [
            <button
                type="button"
                key={key}
                aria-label={'Remove ' + (facet?.name || key) + ' filter'}
                onClick={() => change({ ...filters, [key]: key === 'kind' ? 'all' : '' })}
            >
                {text}
                <X size={15} aria-hidden />
            </button>,
        ]
    })
    const matches = draft ? index.match(draft).size : count
    return (
        <>
            <div className="collection-head">
                <div className="collection-head__title">
                    <h2>
                        {copy.collectionHeading}
                        <span aria-hidden="true">.</span>
                    </h2>
                    <p className="measure">
                        {promotion || (delivery ? copy.collectionIntro : 'Explore frames for pickup.')}
                    </p>
                </div>
                <CollectionTabs
                    value={kind}
                    onChange={(value) => change({ ...filters, kind: value })}
                    options={kinds}
                />
            </div>
            {collections.length > 0 && (
                <div role="group" aria-label="Featured collections" className="gallery-options">
                    {collections.map((item) => (
                        <button
                            key={item}
                            type="button"
                            aria-pressed={item === collection}
                            onClick={() =>
                                change({ ...filters, collection: item === collection ? '' : item })
                            }
                        >
                            {item}
                        </button>
                    ))}
                </div>
            )}
            <div className="filters-bar">
                <div className="filter-search">
                    <Search size={21} aria-hidden />
                    <input
                        id="frame-search"
                        type="search"
                        autoComplete="off"
                        enterKeyHint="search"
                        maxLength={140}
                        ref={field}
                        value={q}
                        onChange={(e) => change({ ...filters, q: e.target.value }, true)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                change(filters, true)
                                field.current?.blur()
                            }
                        }}
                        placeholder={shortHint ? 'Search frames' : copy.searchPlaceholder}
                        aria-label={copy.searchPlaceholder}
                    />
                    {q && (
                        <button
                            type="button"
                            className="luma-icon-btn"
                            aria-label="Clear search"
                            onClick={() => {
                                change({ ...filters, q: '' })
                                field.current?.focus()
                            }}
                        >
                            <X size={18} />
                        </button>
                    )}
                </div>
                <button
                    className="toggle-filters"
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={!!draft}
                    onClick={() => setDraft(filters)}
                >
                    <SlidersHorizontal size={18} /> Filters
                </button>
                <Fields filters={filters} facets={index.facets} change={change} />
            </div>
            {draft && (
                <Modal title="Filters" onClose={() => setDraft(null)}>
                    <div className="filter-sheet">
                        <Fields facets={index.facets} filters={draft} change={setDraft} />
                        <div className="line">
                            <Button variant="ghost" onClick={() => setDraft(emptyFilters)}>
                                Reset
                            </Button>
                            <Button
                                onClick={() => {
                                    change(draft)
                                    setDraft(null)
                                }}
                            >
                                <span aria-live="polite">
                                    Apply · {matches} {matches === 1 ? 'product' : 'products'}
                                </span>
                            </Button>
                        </div>
                    </div>
                </Modal>
            )}
            <div className="collection-meta line">
                <span className="tabular" aria-live="polite" aria-atomic="true">
                    {count} {count === 1 ? 'product' : 'products'}
                </span>
                {chips.length > 0 && (
                    <div className="filter-chips">
                        {chips}
                        <button className="filter-reset" type="button" onClick={() => change(emptyFilters)}>
                            {copy.clearFilters}
                        </button>
                    </div>
                )}
            </div>
        </>
    )
}
