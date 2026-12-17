import TestEmail from '../TestEmail'
import { Link, router, usePage } from '@inertiajs/react'
import { useEffect, useState } from 'react'
import { ArrowRight, Eye, History, Save, ShieldCheck } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { ShopMark } from '../components/ShopMark'
import { Modal } from '../components/ui/Primitives'
import { FileField } from '../components/ui/FileField'
import { FormFeedback } from '../components/ui/FormFeedback'
import { useUnsavedChanges } from '../components/ui/useUnsavedChanges'
import type { Shared } from '../types'
import type { Shop } from '../catalog'
import { money, stamp } from '../region'
import '../../css/catalog.css'
import '../../css/settings.css'

type Values = Omit<Shop, 'logoUrl' | 'iconUrl' | 'heroUrl' | 'setup_pending' | 'storage_zone'> & {
    sender: string
    reply_to: string
    invite_intro: string
    reset_intro: string
    update_intro: string
    customer_email: boolean
    staff_email: boolean
    alert_recipients: number[]
    logo_hash: string | null
    icon_hash: string | null
    hero_hash: string | null
}
type Key = keyof Values
type Snapshot = Partial<Values>
type ImageKey = 'logo' | 'icon' | 'hero'
type Version = {
    at: string | null
    by: string | null
    version: number
    reason: string
    fields: string[]
    values: Snapshot
}
type Editor = { published: Snapshot; draft: Snapshot | null; history: Version[] }
type Price = { selling_price: number; cost: number | null; discount_price: number | null }
type Props = {
    choices: { id: number; sku: string; name: string; finish: string; model: boolean }[]
    collections: string[]
    version: number
    step: number | null
    setupWarnings: string[]
    publishFinance: boolean
    central: Editor | null
    branch: Editor | null
    keys: Key[]
    overrideKeys: Key[]
    cutover: { catalogue: (Price & { id: number; sku: string })[]; etag: string; blockers: string[] } | null
    recipients: { id: number; name: string }[]
    environment: { url: string; mailer: string } | null
}

const steps = [
    [
        'Secure your account',
        'Review your owner login, password and active sessions. Only this account can complete setup.',
        '/account',
        'Review security',
    ],
    [
        'Introduce your business',
        'Set your display and legal names, addresses, contact details, colors and brand images.',
        '#identity',
        'Edit identity',
    ],
    [
        'Set your region',
        'Apply a suggested market or enter a country, currency, time zone and local formats.',
        '#region',
        'Review region',
    ],
    [
        'Prepare your first branch',
        'Check location, hours, manager and pickup, then review services and branch overrides here.',
        '/admin/access',
        'Manage branches',
    ],
    [
        'Review payment and policies',
        'Check your taxes, receipt and order terms. Add manual destinations and evidence instructions for each branch.',
        '/admin/payments',
        'Manage payments',
    ],
    [
        'Prepare the storefront',
        'Review published products, the featured collection, size guide, shop information and photography.',
        '/admin/catalog',
        'Manage catalogue',
    ],
    [
        'Preview and finish',
        'Review your domain, discoverability, desktop, mobile, email and print previews. Finish to open access on this installation.',
        '/admin/discovery',
        'Review discovery',
    ],
]
const labels: Partial<Record<Key, string>> = {
    services: 'Available services',
    closures: 'Closures, one local date per line (YYYY-MM-DD)',
    pickup: 'Pickup instructions',
    delivery: 'Delivery options',
    handover_policy: 'Handover policy',
    fitting: 'Fitting instructions',
    preparation: 'Preparation rules',
    delivery_enabled: 'Owner-arranged delivery',
    delivery_areas: 'Delivery areas',
    time_zone: 'Time zone',
    name: 'Shop name',
    business_id: 'Business identifiers',
    legal_name: 'Legal name',
    addresses: 'Addresses',
    contacts: 'Phone and email',
    hours: 'Opening hours',
    promotion: 'Collection announcement',
    about: 'About page',
    contact: 'Contact page',
    footer: 'Footer text',
    policies: 'Business and refund policies',
    size_guide: 'Size guide',
    public_url: 'Public HTTPS origin',
    sender: 'Sender display name',
    reply_to: 'Reply address',
    invite_intro: 'Invitation introduction',
    reset_intro: 'Password reset introduction',
    update_intro: 'Update introduction',
    customer_email: 'Email customer updates',
    staff_email: 'Email team updates',
    receipt_footer: 'Receipt footer',
    tax_label: 'Tax label',
    invoice_prefix: 'Invoice prefix',
    postal_label: 'Postal code label',
    address_required: 'Require a delivery address',
    postal_required: 'Require a delivery postal code',
    tax_inclusive: 'Prices include tax',
}
const presets = [
    {
        title: 'Ethiopia',
        country: 'ET',
        currency: 'ETB',
        dial_code: '+251',
        time_zone: 'Africa/Addis_Ababa',
        postal_label: 'Postal code',
    },
    {
        title: 'United Kingdom',
        country: 'GB',
        currency: 'GBP',
        dial_code: '+44',
        time_zone: 'Europe/London',
        postal_label: 'Postcode',
    },
    {
        title: 'United Arab Emirates',
        country: 'AE',
        currency: 'AED',
        dial_code: '+971',
        time_zone: 'Asia/Dubai',
        postal_label: 'Postal code',
    },
]
function valueText(value: unknown): string {
    if (value == null || value === '') return '—'
    if (Array.isArray(value)) return value.map(valueText).join(' · ') || '—'
    if (typeof value === 'object')
        return Object.entries(value)
            .map(([k, v]) => k.replaceAll('_', ' ') + ' ' + v)
            .join(' · ')
    return String(value)
}
function Diff({ before, after }: { before: Snapshot; after: Snapshot }) {
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])) as Key[]
    const changes = keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    if (!changes.length) return <p>No field changes.</p>
    return (
        <div className="config-changes">
            {changes.map((k) => (
                <div key={k}>
                    <strong>{labels[k] || k.replaceAll('_', ' ')}</strong>
                    <del>{valueText(before[k])}</del>
                    <span>{valueText(after[k])}</span>
                </div>
            ))}
        </div>
    )
}

function useMedia(file: File | null | undefined, original: string | null) {
    const [preview, setPreview] = useState<string | null>(null)
    useEffect(() => {
        if (!file) return
        const url = URL.createObjectURL(file)
        setPreview(url)
        return () => URL.revokeObjectURL(url)
    }, [file])
    return file ? preview : file === null ? null : original
}

const timeZoneList = (
    <datalist id="timezone-list">
        {Intl.supportedValuesOf?.('timeZone').map((t) => (
            <option key={t} value={t} />
        ))}
    </datalist>
)

export default function ShopSettings(props: Props) {
    const { workspace } = usePage<Shared>().props
    return <Settings key={workspace!.branch_id} {...props} />
}

function Settings({
    choices,
    collections,
    version,
    step,
    setupWarnings,
    publishFinance,
    keys,
    central,
    branch,
    overrideKeys,
    cutover,
    recipients,
    environment,
}: Props) {
    const { workspace, shop, auth, errors } = usePage<Shared>().props
    const branch_id = workspace!.branch_id!
    const can = (permission: string) => workspace!.permissions.includes(permission)
    const owner = auth.user?.role === 'owner'
    const [scope, setScope] = useState<'business' | 'branch'>(central ? 'business' : 'branch')
    const branchMode = scope === 'branch'
    const current = branchMode ? branch : central
    const [draft, setDraft] = useState<Snapshot>(central?.draft ?? central?.published ?? {})
    const [overrides, setOverrides] = useState<Snapshot>(branch?.draft ?? branch?.published ?? {})
    const [images, setImages] = useState<Partial<Record<ImageKey, File | null>>>({})
    const [reason, setReason] = useState('')
    const [confirmed, setConfirmed] = useState(false)
    const [charges, setCharges] = useState<Record<string, number>>({})
    function clearReplacements() {
        setPrices({})
        setCharges({})
    }
    const [prices, setPrices] = useState<Record<number, Partial<Record<keyof Price, string>>>>({})
    const [preview, setPreview] = useState('')
    const [pending, setPending] = useState(false)
    const [progress, setProgress] = useState<number>()
    const [expected, setExpected] = useState(version)
    const [review, setReview] = useState<Version | null>(null)
    const values = branchMode ? overrides : draft
    const dirty =
        !!current &&
        (values !== (current.draft ?? current.published) || !!Object.keys(images).length || !!reason)
    useUnsavedChanges(dirty)
    function switchScope(next: 'business' | 'branch') {
        if (next === scope || pending) return
        if (
            dirty &&
            !window.confirm('Switch settings and discard unsaved changes? Save a draft first to keep them.')
        )
            return
        setDraft(central?.draft ?? central?.published ?? {})
        setOverrides(branch?.draft ?? branch?.published ?? {})
        setReason('')
        setImages({})
        clearReplacements()
        setConfirmed(false)
        setScope(next)
    }
    const data = { ...shop, ...values } as Values
    const permitted = (k: Key) => (branchMode ? overrideKeys.includes(k) : keys.includes(k))
    const update = (k: Key, value: Values[Key]) => {
        const change = branchMode ? setOverrides : setDraft
        change((prev) => ({ ...prev, [k]: value }))
        if (k === 'currency' || k === 'precision') clearReplacements()
        if (
            [
                'currency',
                'precision',
                'delivery_fee',
                'lens_options',
                'tax_bps',
                'tax_inclusive',
                'rounding',
            ].includes(k)
        )
            setConfirmed(false)
    }
    const isCurrencyChange =
        !branchMode && !!cutover && (data.currency !== shop.currency || data.precision !== shop.precision)
    const chargesToReview = [
        { key: 'delivery', label: 'Delivery fee', old: shop.delivery_fee, amount: data.delivery_fee },
        ...data.lens_options.map((option) => ({
            key: 'lens-' + option.id,
            label: option.label,
            old: shop.lens_options.find((item) => item.id === option.id)?.amount ?? 0,
            amount: option.amount,
        })),
    ].filter((item) => item.old || item.amount)
    const changeCharge = (key: string, amount: string) => {
        const next = { ...charges }
        if (amount === '') delete next[key]
        else {
            next[key] = Number(amount)
            if (key === 'delivery') update('delivery_fee', Number(amount))
            else
                update(
                    'lens_options',
                    data.lens_options.map((lens) =>
                        'lens-' + lens.id === key ? { ...lens, amount: Number(amount) } : lens,
                    ),
                )
        }
        setCharges(next)
        setConfirmed(false)
    }
    const financeKeys: Key[] = [
        'tax_bps',
        'tax_label',
        'tax_inclusive',
        'invoice_prefix',
        'receipt_footer',
        'rounding',
        'delivery_fee',
        'lens_options',
    ]
    const canPublish =
        can('settings.publish') &&
        (branchMode ||
            publishFinance ||
            !financeKeys.some((k) => JSON.stringify(draft[k]) !== JSON.stringify(central?.published[k])))
    const url = (kind: ImageKey) => {
        const hash = values[(kind + '_hash') as 'logo_hash' | 'icon_hash' | 'hero_hash']
        return hash
            ? '/admin/settings/images/shop-' + kind + '/' + hash
            : hash === null
              ? null
              : shop[(kind + 'Url') as 'logoUrl' | 'iconUrl' | 'heroUrl']
    }
    const logo = useMedia(branchMode ? undefined : images.logo, url('logo'))
    const icon = useMedia(branchMode ? undefined : images.icon, url('icon'))
    const hero = useMedia(branchMode ? undefined : images.hero, url('hero'))
    const headline = data.hero.filter(Boolean)
    const stale = version !== expected
    const target = review?.values ?? values
    function save(operation: 'draft' | 'publish' | 'restore' | 'discard', restore?: number) {
        if (pending || stale) return
        setProgress(undefined)
        setPending(true)
        const editing = operation === 'draft' || operation === 'publish'
        const payload: Snapshot = { ...values }
        if ('group_separator' in payload)
            payload.group_separator =
                payload.group_separator === ' ' ? 'space' : payload.group_separator || 'none'
        const replacements =
            isCurrencyChange && operation === 'publish'
                ? Object.fromEntries(
                      (cutover?.catalogue ?? []).map((row) => [
                          row.id,
                          {
                              selling_price: prices[row.id]?.selling_price || null,
                              cost: prices[row.id]?.cost || null,
                              discount_price: prices[row.id]?.discount_price || null,
                          },
                      ]),
                  )
                : undefined
        const uploads =
            branchMode || !editing
                ? {}
                : Object.fromEntries(
                      Object.entries(images).map(([key, file]) =>
                          file ? [key, file] : ['reset_' + key, true],
                      ),
                  )
        router.post(
            '/admin/settings/revision',
            {
                branch_id,
                scope,
                version: expected,
                operation,
                reason:
                    reason.trim() ||
                    {
                        draft: 'Save private changes',
                        publish: 'Publish reviewed settings',
                        restore: 'Restore publication ' + restore,
                        discard: 'Discard private changes',
                    }[operation],
                ...(restore !== undefined ? { restore } : {}),
                ...(editing ? { settings_json: JSON.stringify(payload) } : {}),
                ...(isCurrencyChange && operation === 'publish'
                    ? {
                          cutover_json: JSON.stringify({
                              confirmed,
                              etag: cutover!.etag,
                              prices: replacements,
                              charges,
                          }),
                      }
                    : {}),
                ...uploads,
            },
            {
                preserveScroll: true,
                preserveState: 'errors',
                onProgress: (event) => setProgress(event?.percentage),
                onFinish: () => setPending(false),
                onError: () => {
                    setConfirmed(false)
                    setReview(null)
                },
            },
        )
    }
    function move(next: number) {
        if (pending || !step) return
        if (
            dirty &&
            !window.confirm('Continue setup and discard unsaved changes? Save a draft first to keep them.')
        )
            return
        if (
            next === 8 &&
            !window.confirm(
                [
                    ...setupWarnings,
                    'I have reviewed the setup and understand any remaining issues. Allow customers to browse this installation?',
                ].join('\n\n'),
            )
        )
            return
        setPending(true)
        router.post(
            '/admin/settings/setup',
            { branch_id, step: next, version: expected, confirmed: next === 8 },
            { preserveState: 'errors', onFinish: () => setPending(false) },
        )
    }
    const field = (k: Key, type = 'textarea', label?: string) => {
        if (!permitted(k)) return null
        const common = {
            name: k,
            value: String(data[k] ?? ''),
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                update(k, e.target.value),
        }
        if (typeof data[k] === 'boolean')
            return (
                <label key={k} className="catalog-choice">
                    <input
                        type="checkbox"
                        name={k}
                        checked={Boolean(data[k])}
                        onChange={(e) => update(k, e.target.checked)}
                    />
                    {label || labels[k]}
                </label>
            )
        return (
            <label key={k}>
                {label || labels[k] || k.replaceAll('_', ' ')}
                {type === 'textarea' ? (
                    <textarea rows={3} {...common} />
                ) : (
                    <input
                        type={type}
                        {...common}
                        list={k === 'time_zone' ? 'timezone-list' : undefined}
                        maxLength={k === 'name' ? 40 : undefined}
                    />
                )}
            </label>
        )
    }
    const select = (k: Key, label: string, options: [string | number, string][]) =>
        permitted(k) ? (
            <label key={k}>
                {label}
                <select
                    name={k}
                    value={String(data[k] ?? '')}
                    onChange={(e) =>
                        update(k, typeof data[k] === 'number' ? Number(e.target.value) : e.target.value)
                    }
                >
                    {options.map(([value, text]) => (
                        <option value={value} key={value}>
                            {text}
                        </option>
                    ))}
                </select>
            </label>
        ) : null
    const integer = (k: 'delivery_fee' | 'tax_bps', label: string) => (
        <label>
            {label}
            <input
                type="number"
                min="0"
                required
                name={k}
                value={data[k]}
                onChange={(e) => update(k, Number(e.target.value))}
            />
        </label>
    )
    const blocks = (title: string, items: Key[], id?: string) =>
        items.some(permitted) ? (
            <section className="panel stack" id={id}>
                <h2>{title}</h2>
                <div className="grid-fields">{items.map((k) => field(k))}</div>
            </section>
        ) : null
    const previewAsset = (kind: ImageKey, src: string | null, title: string) => (
        <div className="stack" key={kind}>
            <FileField
                name={kind}
                label={title}
                kind="brand"
                value={images[kind] ?? null}
                disabled={pending}
                onChange={(file) =>
                    setImages((previous) => {
                        const next = { ...previous }
                        if (file) next[kind] = file
                        else delete next[kind]
                        return next
                    })
                }
            />
            {src && (
                <>
                    <img src={src} alt={'Preview of ' + title} className="brand-sample" />
                    <button
                        type="button"
                        className="btn secondary"
                        disabled={pending}
                        onClick={() => setImages((i) => ({ ...i, [kind]: null }))}
                    >
                        Use default {title.toLowerCase()}
                    </button>
                </>
            )}
        </div>
    )
    const multiple = <T extends string | number>(
        title: string,
        options: [T, string][],
        selected: T[],
        set: (value: T[]) => void,
    ) => (
        <fieldset>
            <legend>{title}</legend>
            <div className="grid-fields config-choices">
                {options.map(([id, label]) => (
                    <label key={id} className="catalog-choice">
                        <input
                            type="checkbox"
                            checked={selected.includes(id)}
                            onChange={(e) =>
                                set(
                                    e.target.checked
                                        ? [...selected, id]
                                        : selected.filter((item) => item !== id),
                                )
                            }
                        />
                        {label}
                    </label>
                ))}
            </div>
        </fieldset>
    )
    const actionLinks = [
        ['branches.view', '/admin/access', 'Team & branches'],
        ['products.view', '/admin/catalog', 'Catalogue & attributes'],
        ['inventory.view', '/admin/inventory', 'Stock thresholds'],
        ['seo.view', '/admin/discovery', 'SEO & discoverability'],
    ]
    const wizard = step ? steps[step - 1] : null
    return (
        <div className="desk stack config">
            <ShopHead title="Business settings" />
            <h1>Business settings</h1>
            <TestEmail />
            {wizard && step && (
                <section className="config-wizard panel stack">
                    <strong>
                        <ShieldCheck /> Private setup · Step {step} of 7
                    </strong>
                    <progress value={step} max={7} />
                    <h2>{wizard[0]}</h2>
                    <p>{wizard[1]}</p>
                    <a href={wizard[2]}>{wizard[3]}</a>
                    {step >= 4 && setupWarnings.length > 0 && (
                        <div role="status">
                            <strong>Before opening the shop</strong>
                            {setupWarnings.map((warning) => (
                                <p key={warning}>{warning}</p>
                            ))}
                        </div>
                    )}
                    <p>Save any changes below before continuing. Setup resumes here when you return.</p>
                    <div className="actions">
                        {step > 1 && (
                            <button
                                className="btn secondary"
                                disabled={pending}
                                onClick={() => move(step - 1)}
                            >
                                Previous
                            </button>
                        )}
                        <button className="btn" disabled={pending || stale} onClick={() => move(step + 1)}>
                            {step === 7 ? 'Finish setup' : 'Continue'}
                            <ArrowRight size={18} />
                        </button>
                    </div>
                </section>
            )}
            <nav className="actions" aria-label="Related settings">
                {actionLinks.map(
                    ([key, href, label]) =>
                        can(key) && (
                            <Link key={key} className="btn secondary" href={href}>
                                {label}
                            </Link>
                        ),
                )}
                {owner && (
                    <Link className="btn secondary" href="/admin/payments">
                        Branch payment methods
                    </Link>
                )}
            </nav>
            {central && branch && (
                <div className="gallery-options" role="group" aria-label="Settings scope">
                    <button
                        disabled={pending}
                        aria-pressed={!branchMode}
                        onClick={() => switchScope('business')}
                    >
                        Whole business
                    </button>
                    <button
                        disabled={pending}
                        aria-pressed={branchMode}
                        onClick={() => switchScope('branch')}
                    >
                        Branch · {workspace!.branches.find((b) => b.id === branch_id)?.name}
                    </button>
                </div>
            )}
            {timeZoneList}
            {!current ? (
                <div className="panel">
                    <h2>{shop.name}</h2>
                    <p>{shop.contacts}</p>
                    <p>{shop.addresses}</p>
                    <p>{shop.policies}</p>
                </div>
            ) : (
                <>
                    <div className="panel config-bar">
                        <strong>
                            {current.draft ? 'Private draft' : 'Published'} · Version {version}
                            {dirty && ' · Unsaved changes'}
                        </strong>
                        <div className="actions">
                            <button
                                className="btn secondary"
                                onClick={() =>
                                    setPreview(
                                        window.matchMedia('(orientation: portrait)').matches
                                            ? 'Mobile'
                                            : 'Desktop',
                                    )
                                }
                            >
                                <Eye size={18} />
                                Preview
                            </button>
                            <a className="btn secondary" href="#review">
                                Review changes
                            </a>
                            {current.history.length > 0 && (
                                <a href="#versions">
                                    <History size={18} /> History
                                </a>
                            )}
                        </div>
                    </div>
                    <form
                        className="stack"
                        aria-busy={pending}
                        onSubmit={(e) => {
                            e.preventDefault()
                            save(canPublish ? 'publish' : 'draft')
                        }}
                    >
                        {branchMode ? (
                            <section className="panel stack">
                                <h2>Branch overrides</h2>
                                <p>
                                    Inherited fields follow the published business settings. Clear a local
                                    override to restore inheritance on publication.
                                </p>
                                {overrideKeys.map((k) => {
                                    const local = Object.hasOwn(values, k)
                                    return (
                                        <div key={k} className="config-override">
                                            <div>
                                                {local ? (
                                                    field(k, k === 'time_zone' ? 'text' : 'textarea')
                                                ) : (
                                                    <>
                                                        <strong>{labels[k]}</strong>
                                                        <p>{valueText(data[k])}</p>
                                                    </>
                                                )}
                                            </div>
                                            <label className="catalog-choice">
                                                <input
                                                    type="checkbox"
                                                    checked={local}
                                                    onChange={(e) => {
                                                        if (e.target.checked) update(k, data[k])
                                                        else
                                                            setOverrides((prev) => {
                                                                const next = { ...prev }
                                                                delete next[k]
                                                                return next
                                                            })
                                                    }}
                                                />
                                                {local ? 'Overridden' : 'Inherited'}
                                            </label>
                                        </div>
                                    )
                                })}
                            </section>
                        ) : (
                            <>
                                {owner && (
                                    <section className="panel stack" id="identity">
                                        <h2>Identity & brand</h2>
                                        <div className="grid-fields">
                                            {field('name', 'text')}
                                            {field('legal_name', 'text')}
                                            {field('business_id', 'text')}
                                            {field('primary', 'color', 'Brand color')}
                                            {field('accent', 'color', 'Action color')}
                                            {select('typography', 'Typeface', [
                                                ['DM Sans', 'DM Sans'],
                                                ['System', 'System'],
                                                ['Georgia', 'Georgia'],
                                            ])}
                                        </div>
                                        <p>
                                            Use PNG, JPEG or WebP images up to 2 MB and 2048 × 2048 pixels. A
                                            transparent portrait works best for the hero.
                                        </p>
                                        <div className="grid-fields">
                                            {previewAsset('logo', logo, 'Logo or spectacles mark')}
                                            {previewAsset('icon', icon, 'Favicon')}
                                            {previewAsset('hero', hero, 'Hero portrait')}
                                        </div>
                                    </section>
                                )}
                                {permitted('hero') && (
                                    <section className="panel stack">
                                        <h2>Storefront</h2>
                                        <div className="grid-fields">
                                            {[0, 1, 2].map((i) => (
                                                <label key={i}>
                                                    Hero line {i + 1}
                                                    {i === 2 && ' (optional)'}
                                                    <input
                                                        maxLength={18}
                                                        value={data.hero[i] ?? ''}
                                                        required={i < 2}
                                                        onChange={(e) => {
                                                            const lines = data.hero.slice()
                                                            lines[i] = e.target.value
                                                            if (!lines[2]?.trim()) lines.length = 2
                                                            update('hero', lines)
                                                        }}
                                                    />
                                                </label>
                                            ))}
                                        </div>
                                        {field('promotion')}
                                        {permitted('featured_model') && (
                                            <label>
                                                3D spotlight below the hero
                                                <select
                                                    name="featured_model"
                                                    value={data.featured_model || ''}
                                                    onChange={(e) =>
                                                        update(
                                                            'featured_model',
                                                            Number(e.target.value) || null,
                                                        )
                                                    }
                                                >
                                                    <option value="">No spotlight</option>
                                                    {choices
                                                        .filter((f) => f.model)
                                                        .map((f) => (
                                                            <option value={f.id} key={f.id}>
                                                                {f.name} · {f.sku}
                                                            </option>
                                                        ))}
                                                </select>
                                            </label>
                                        )}
                                        {choices.length > 0 &&
                                            multiple(
                                                'Show these products first',
                                                choices.map((f) => [f.id, f.name + ' · ' + f.sku]),
                                                data.featured,
                                                (v) => update('featured', v),
                                            )}
                                        {collections.length > 0 &&
                                            multiple(
                                                'Highlight collections',
                                                collections.map((c) => [c, c]),
                                                data.collections,
                                                (v) => update('collections', v),
                                            )}
                                        <label>
                                            Social links, one HTTPS URL per line
                                            <textarea
                                                value={data.socials.join('\n')}
                                                onChange={(e) =>
                                                    update(
                                                        'socials',
                                                        e.target.value ? e.target.value.split('\n') : [],
                                                    )
                                                }
                                            />
                                        </label>
                                    </section>
                                )}
                                {blocks('Contact & public pages', [
                                    'contacts',
                                    'addresses',
                                    'hours',
                                    'about',
                                    'contact',
                                    'footer',
                                    'policies',
                                ])}
                                {owner && (
                                    <section id="region" className="stack panel">
                                        <h2>Region & formats</h2>
                                        <p>
                                            Start with a preset or edit the fields for another market. A
                                            currency change requires a separate price review before
                                            publication.
                                        </p>
                                        <div className="actions">
                                            {presets.map(({ title, ...preset }) => (
                                                <button
                                                    type="button"
                                                    key={title}
                                                    className="btn secondary"
                                                    onClick={() => {
                                                        setDraft((prev) => ({
                                                            ...prev,
                                                            ...preset,
                                                            precision: 2,
                                                            group_separator: ',',
                                                            decimal_separator: '.',
                                                            date_format: 'd/m/Y',
                                                            clock: 24,
                                                            week_start: 1,
                                                        }))
                                                        if (
                                                            data.currency !== preset.currency ||
                                                            data.precision !== 2
                                                        )
                                                            clearReplacements()
                                                        setConfirmed(false)
                                                    }}
                                                >
                                                    {title}
                                                </button>
                                            ))}
                                        </div>
                                        <div className="grid-fields">
                                            {field('country', 'text', 'Country code, two letters')}
                                            {field('currency', 'text', 'Currency code, three letters')}
                                            {select('precision', 'Decimal places', [
                                                [0, '0'],
                                                [2, '2'],
                                                [3, '3'],
                                            ])}
                                            {field('time_zone', 'text')}
                                            {field('dial_code', 'text', 'Dialing code')}
                                            {select('decimal_separator', 'Decimal separator', [
                                                ['.', 'Point'],
                                                [',', 'Comma'],
                                            ])}
                                            {select('group_separator', 'Grouping separator', [
                                                [',', 'Comma'],
                                                ['.', 'Point'],
                                                [' ', 'Space'],
                                                ['', 'None'],
                                            ])}
                                            {select('date_format', 'Date format', [
                                                ['d/m/Y', '31/12/2026'],
                                                ['m/d/Y', '12/31/2026'],
                                                ['Y-m-d', '2026-12-31'],
                                                ['d M Y', '31 Dec 2026'],
                                            ])}
                                            {select('clock', 'Clock', [
                                                [12, '12 hours'],
                                                [24, '24 hours'],
                                            ])}
                                            {select(
                                                'week_start',
                                                'Week starts',
                                                [
                                                    'Sunday',
                                                    'Monday',
                                                    'Tuesday',
                                                    'Wednesday',
                                                    'Thursday',
                                                    'Friday',
                                                    'Saturday',
                                                ].map((d, i) => [i, d]),
                                            )}
                                            {field('address_required')}
                                            {field('postal_required')}
                                            {field('postal_label', 'text')}
                                        </div>
                                        <p>Number preview · {money(1234567, data)}</p>
                                    </section>
                                )}
                                {blocks('Services & fulfillment', [
                                    'services',
                                    'closures',
                                    'pickup',
                                    'delivery_enabled',
                                    'delivery',
                                    'delivery_areas',
                                    'handover_policy',
                                    'fitting',
                                    'preparation',
                                ])}
                                {permitted('size_guide') && (
                                    <section className="panel stack">
                                        <h2>Optical measurements</h2>
                                        {field('size_guide')}
                                        <p>Labels appear alongside dimensions in millimeters.</p>
                                        <div className="grid-fields">
                                            {Object.entries(data.dimensions).map(([k, v]) => (
                                                <label key={k}>
                                                    {k.replaceAll('_', ' ')}
                                                    <input
                                                        required
                                                        value={v}
                                                        onChange={(e) =>
                                                            update('dimensions', {
                                                                ...data.dimensions,
                                                                [k]: e.target.value,
                                                            })
                                                        }
                                                    />
                                                </label>
                                            ))}
                                        </div>
                                    </section>
                                )}
                                {permitted('tax_bps') && (
                                    <section className="panel stack">
                                        <h2>Prices, taxes & documents</h2>
                                        <p>
                                            Enter charges in {data.currency} minor units.{' '}
                                            {10 ** data.precision} minor units equal 1 {data.currency}. For
                                            15% tax, enter 1500 basis points.
                                        </p>
                                        <div className="grid-fields">
                                            {integer('delivery_fee', 'Delivery fee')}
                                            {field('tax_label', 'text')}
                                            {integer('tax_bps', 'Tax rate in basis points')}
                                            {field('tax_inclusive')}
                                            {select('rounding', 'Tax rounding', [
                                                ['half_up', 'Nearest, ties up'],
                                                ['half_even', 'Nearest, ties to even'],
                                                ['down', 'Round down'],
                                            ])}
                                            {field('invoice_prefix', 'text')}
                                            {field('receipt_footer')}
                                        </div>
                                        <h3>Lens options</h3>
                                        {data.lens_options.map((lens, i) => (
                                            <div className="grid-fields" key={i}>
                                                {(['id', 'label', 'amount'] as const).map((k) => (
                                                    <label key={k}>
                                                        {k === 'id'
                                                            ? 'Option code'
                                                            : k === 'amount'
                                                              ? 'Added charge'
                                                              : 'Label'}
                                                        <input
                                                            type={k === 'amount' ? 'number' : 'text'}
                                                            min={k === 'amount' ? 0 : undefined}
                                                            disabled={i === 0 && k !== 'label'}
                                                            required
                                                            value={lens[k]}
                                                            onChange={(e) =>
                                                                update(
                                                                    'lens_options',
                                                                    data.lens_options.map((v, j) =>
                                                                        j === i
                                                                            ? {
                                                                                  ...v,
                                                                                  [k]:
                                                                                      k === 'amount'
                                                                                          ? Number(
                                                                                                e.target
                                                                                                    .value,
                                                                                            )
                                                                                          : e.target.value,
                                                                              }
                                                                            : v,
                                                                    ),
                                                                )
                                                            }
                                                        />
                                                    </label>
                                                ))}
                                                {i !== 0 && (
                                                    <button
                                                        type="button"
                                                        className="btn secondary"
                                                        onClick={() =>
                                                            update(
                                                                'lens_options',
                                                                data.lens_options.filter((_, j) => i !== j),
                                                            )
                                                        }
                                                    >
                                                        Remove option
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                        <div className="actions">
                                            <button
                                                className="btn secondary"
                                                type="button"
                                                onClick={() =>
                                                    update('lens_options', [
                                                        ...data.lens_options,
                                                        { id: '', label: '', amount: 0 },
                                                    ])
                                                }
                                            >
                                                Add lens option
                                            </button>
                                        </div>
                                    </section>
                                )}
                                {isCurrencyChange && cutover && (
                                    <section className="panel stack config-cutover">
                                        <h2>
                                            Review {shop.currency} → {data.currency}
                                        </h2>
                                        {cutover.blockers.map((message) => (
                                            <p key={message} role="alert">
                                                {message}
                                            </p>
                                        ))}
                                        <p>
                                            Enter replacement selling prices and known costs in{' '}
                                            {data.currency} minor units for all variants, including drafts and
                                            retired items. Blank discounts are removed. Review each lens
                                            charge and delivery fee above. Existing documents keep their
                                            currency.
                                        </p>
                                        {chargesToReview.length > 0 && (
                                            <fieldset className="stack">
                                                <legend>Replacement charges</legend>
                                                <p>
                                                    Enter each new charge here in {data.currency} minor units.
                                                    Enter zero to remove a charge. Changes also update the
                                                    fields above.
                                                </p>
                                                <div className="grid-fields">
                                                    {chargesToReview.map((charge) => (
                                                        <label key={charge.key}>
                                                            {charge.label} · {money(charge.old, shop)}
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={999999999}
                                                                value={
                                                                    charges[charge.key] === charge.amount
                                                                        ? charge.amount
                                                                        : ''
                                                                }
                                                                onChange={(e) =>
                                                                    changeCharge(charge.key, e.target.value)
                                                                }
                                                            />
                                                        </label>
                                                    ))}
                                                </div>
                                            </fieldset>
                                        )}
                                        {cutover.catalogue.map((row) => (
                                            <fieldset key={row.id}>
                                                <legend>{row.sku}</legend>
                                                <div className="grid-fields">
                                                    {(
                                                        ['selling_price', 'discount_price', 'cost'] as const
                                                    ).map((k) => (
                                                        <label key={k}>
                                                            {k.replaceAll('_', ' ')} ·{' '}
                                                            {row[k] === null ? 'Unset' : money(row[k], shop)}
                                                            <input
                                                                type="number"
                                                                min={k === 'cost' ? 0 : 1}
                                                                value={prices[row.id]?.[k] ?? ''}
                                                                onChange={(e) => {
                                                                    setConfirmed(false)
                                                                    setPrices((prev) => ({
                                                                        ...prev,
                                                                        [row.id]: {
                                                                            ...prev[row.id],
                                                                            [k]: e.target.value,
                                                                        },
                                                                    }))
                                                                }}
                                                            />
                                                        </label>
                                                    ))}
                                                </div>
                                            </fieldset>
                                        ))}
                                        <label className="catalog-choice">
                                            <input
                                                type="checkbox"
                                                checked={confirmed}
                                                onChange={(e) => setConfirmed(e.target.checked)}
                                            />
                                            I reviewed all new prices, discounts, fees, costs, lens charges
                                            and branch destinations.
                                        </label>
                                    </section>
                                )}
                                {owner && (
                                    <>
                                        <section className="panel stack">
                                            <h2>Communications</h2>
                                            <div className="grid-fields">
                                                {field('sender', 'text')}
                                                {field('reply_to', 'email')}
                                                {field('invite_intro')}
                                                {field('reset_intro')}
                                                {field('update_intro')}
                                                {field('customer_email')}
                                                {field('staff_email')}
                                            </div>
                                            <p>
                                                Account security messages remain enabled. Leave recipients
                                                empty to alert all eligible team members. Recipients must
                                                still have permission for each branch and event.
                                            </p>
                                            {multiple(
                                                'Limit branch alert emails to',
                                                recipients.map((person) => [person.id, person.name]),
                                                data.alert_recipients,
                                                (v) => update('alert_recipients', v),
                                            )}
                                        </section>
                                        <section className="panel stack">
                                            <h2>Public domain & delivery status</h2>
                                            {field('public_url', 'url')}
                                            <p>Configured application origin · {environment?.url}</p>
                                            <p>
                                                {data.public_url === environment?.url
                                                    ? 'Matches application configuration.'
                                                    : 'Links keep the configured origin until the installation administrator updates APP_URL to match.'}{' '}
                                                DNS, domain ownership and TLS certificates require external
                                                verification.
                                            </p>
                                            <p>
                                                Mail transport · {environment?.mailer}. Sender verification is
                                                managed outside the shop.
                                            </p>
                                        </section>
                                    </>
                                )}
                            </>
                        )}
                        <section id="review" className="panel stack">
                            <h2>Review changes</h2>
                            <Diff before={current.published} after={values} />
                            {!branchMode &&
                                Object.keys(images).map((k) => (
                                    <p key={k}>
                                        {k} · {images[k as ImageKey]?.name || 'Restore default'}
                                    </p>
                                ))}
                            <label>
                                Reason for change
                                <input
                                    name="reason"
                                    maxLength={200}
                                    value={reason}
                                    placeholder="For the activity log"
                                    onChange={(e) => setReason(e.target.value)}
                                />
                            </label>
                            <FormFeedback
                                busy={pending}
                                progress={Object.keys(images).length ? progress : undefined}
                                errors={errors}
                            />
                            {stale && (
                                <div className="stack">
                                    <p>
                                        Another editor saved changes. Your entries remain here. Compare the
                                        published values above and the latest draft below.
                                    </p>
                                    {current.draft && <Diff before={current.draft} after={values} />}
                                    <button
                                        type="button"
                                        className="btn secondary"
                                        onClick={() => setExpected(version)}
                                    >
                                        I reviewed version {version}. Keep my edits
                                    </button>
                                </div>
                            )}
                            <p>
                                Saving a draft keeps changes private. Publication applies them to{' '}
                                {branchMode ? 'this branch' : 'the entire business'} together.
                            </p>
                            <div className="actions">
                                <button
                                    className="btn secondary"
                                    type="button"
                                    disabled={pending || stale}
                                    onClick={() => save('draft')}
                                >
                                    <Save size={18} /> Save draft
                                </button>
                                {!canPublish && can('settings.publish') && (
                                    <p>
                                        Publishing these financial changes requires permission at every active
                                        branch.
                                    </p>
                                )}
                                {canPublish && (
                                    <button
                                        className="btn"
                                        type="submit"
                                        disabled={
                                            pending ||
                                            stale ||
                                            (isCurrencyChange && (!confirmed || !!cutover?.blockers.length))
                                        }
                                    >
                                        {branchMode ? 'Publish overrides' : 'Save storefront'}
                                    </button>
                                )}
                                {current.draft && (
                                    <button
                                        type="button"
                                        className="btn secondary"
                                        disabled={pending || stale}
                                        onClick={() => {
                                            if (window.confirm('Discard this unpublished draft?'))
                                                save('discard')
                                        }}
                                    >
                                        Discard draft
                                    </button>
                                )}
                            </div>
                        </section>
                    </form>
                    {current.history.length > 0 && (
                        <section id="versions" className="panel stack">
                            <h2>Publication history</h2>
                            {current.history.map((v) => (
                                <div key={v.version} className="config-override">
                                    <div>
                                        <strong>
                                            Version {v.version} · {v.reason}
                                        </strong>
                                        <p>
                                            {v.by} {v.at && stamp(v.at, shop)}
                                        </p>
                                        <small>
                                            {v.fields.map((k) => k.replaceAll('_', ' ')).join(' · ')}
                                        </small>
                                    </div>
                                    <button className="btn secondary" onClick={() => setReview(v)}>
                                        Compare
                                    </button>
                                </div>
                            ))}
                        </section>
                    )}
                    {review && (
                        <Modal title={'Compare version ' + review.version} onClose={() => setReview(null)}>
                            <div className="config stack">
                                <Diff before={current.published} after={target} />
                                <p>
                                    Restoring records a new publication. Payment methods, staff access and
                                    permissions stay unchanged. A currency change requires a separate price
                                    review.
                                </p>
                                {can('settings.publish') && can('settings.restore') && !current.draft && (
                                    <button
                                        className="btn"
                                        disabled={pending || stale}
                                        onClick={() => save('restore', review.version)}
                                    >
                                        Restore version {review.version}
                                    </button>
                                )}
                            </div>
                        </Modal>
                    )}
                    {preview && (
                        <Modal wide title="Private preview" onClose={() => setPreview('')}>
                            <div className="config stack">
                                <div className="gallery-options" role="group" aria-label="Preview mode">
                                    {['Desktop', 'Mobile', 'Email', 'Print'].map((mode) => (
                                        <button
                                            key={mode}
                                            aria-pressed={preview === mode}
                                            onClick={() => setPreview(mode)}
                                        >
                                            {mode}
                                        </button>
                                    ))}
                                </div>
                                <article
                                    className={
                                        'config-preview ' +
                                        (preview === 'Desktop' ? 'preview-desktop' : preview.toLowerCase())
                                    }
                                    style={
                                        {
                                            '--preview-color': data.primary,
                                            '--preview-accent': data.accent,
                                            fontFamily:
                                                data.typography === 'DM Sans'
                                                    ? 'var(--font-sans)'
                                                    : data.typography === 'System'
                                                      ? 'system-ui'
                                                      : 'Georgia',
                                        } as React.CSSProperties
                                    }
                                >
                                    <header>
                                        <ShopMark logoUrl={logo} />
                                        {data.name}
                                    </header>
                                    {preview === 'Print' ? (
                                        <div className="stack">
                                            <strong>{data.invoice_prefix} · Sample invoice</strong>
                                            <p>
                                                {data.legal_name} {data.business_id}
                                            </p>
                                            <p>{data.addresses}</p>
                                            <p>{data.contacts}</p>
                                            <p>
                                                {data.tax_label} · {data.tax_bps} basis points
                                            </p>
                                            <p>{data.receipt_footer}</p>
                                        </div>
                                    ) : preview === 'Email' ? (
                                        <div className="stack">
                                            <p>From {data.sender || data.name}</p>
                                            <p>{data.update_intro}</p>
                                            <p>Your order status has changed.</p>
                                            <strong>View updates</strong>
                                        </div>
                                    ) : (
                                        <>
                                            <div className={hero ? 'config-hero' : 'config-hero showroom'}>
                                                <h3
                                                    className={
                                                        headline.some((line) => [...line].length > 13)
                                                            ? 'long'
                                                            : undefined
                                                    }
                                                >
                                                    {headline.map((line, i) => (
                                                        <span key={i}>
                                                            {i === headline.length - 1 ? (
                                                                <>
                                                                    {line.replace(/\.+$/, '')}
                                                                    <i>.</i>
                                                                </>
                                                            ) : (
                                                                line + ' '
                                                            )}
                                                        </span>
                                                    ))}
                                                </h3>
                                                <img
                                                    src={
                                                        hero ||
                                                        (preview === 'Mobile'
                                                            ? '/hero/showroom-mobile.webp'
                                                            : '/hero/showroom.webp')
                                                    }
                                                    alt={hero ? 'Hero portrait preview' : ''}
                                                />
                                            </div>
                                            <div>
                                                <strong>{data.promotion}</strong>
                                                <p>{data.pickup}</p>
                                                <p>{data.delivery_enabled && data.delivery}</p>
                                                <p>{data.footer}</p>
                                            </div>
                                        </>
                                    )}
                                </article>
                            </div>
                        </Modal>
                    )}
                </>
            )}
        </div>
    )
}
