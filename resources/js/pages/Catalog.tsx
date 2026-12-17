import { Form, Link, router, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { ArrowLeft, Eye, Plus } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { GalleryEditor } from '../components/GalleryEditor'
import { FormFeedback } from '../components/ui/FormFeedback'
import { useUnsavedChanges } from '../components/ui/useUnsavedChanges'
import type { Product, ManagedProduct, ManagedVariant, Field } from '../catalog'
import { major, minor, currencyStep, region, type Shared } from '../types'
import '../../css/catalog.css'

type Props = {
    products: {
        data: (Product & { variants_count: number })[]
        next_page_url: string | null
        prev_page_url: string | null
    }
    search: { q?: string; status?: string }
    fields: Field[]
    editing: ManagedProduct | null
    creating: boolean
}

function FieldEditor({ field, branch }: { field?: Field; branch: number }) {
    const custom = !field || field.key.startsWith('custom_')
    return (
        <details className="panel">
            <summary>{field?.label || 'Add a custom specification'}</summary>
            <Form
                action="/admin/catalog/fields"
                method="post"
                className="stack"
                options={{ preserveScroll: true }}
                transform={(data) => ({
                    ...data,
                    branch_id: branch,
                    id: field?.id,
                    choices: String(data.choices)
                        .split('\n')
                        .map((v) => v.trim())
                        .filter(Boolean),
                })}
            >
                {({ errors, processing }) => (
                    <>
                        <label>
                            Field name
                            <input readOnly={!custom} name="label" defaultValue={field?.label} required />
                        </label>
                        <label>
                            Permitted values, one per line
                            <textarea name="choices" rows={5} defaultValue={field?.choices.join('\n')} />
                        </label>
                        <FormFeedback busy={processing} errors={errors} pending="Saving field choices…" />
                        <div className="actions">
                            <button className="btn" disabled={processing}>
                                Save choices
                            </button>
                        </div>
                    </>
                )}
            </Form>
        </details>
    )
}

function Choice({
    field,
    name = field.key,
    value,
    required = false,
    onSelect,
}: {
    field: Field
    name?: string
    value?: string | null
    required?: boolean
    onSelect?: (value: string) => void
}) {
    return (
        <label>
            {field.label}
            <select
                onChange={(e) => onSelect?.(e.target.value)}
                name={name}
                required={required}
                defaultValue={value || ''}
            >
                <option value="">{required ? 'Choose a value' : 'Unspecified'}</option>
                {field.choices.map((item) => (
                    <option key={item}>{item}</option>
                ))}
            </select>
        </label>
    )
}

function VariantInputs({
    frame,
    index,
    fields,
    costs,
    accessory,
}: {
    frame?: ManagedVariant
    index: number
    fields: Record<string, Field>
    costs: boolean
    accessory: boolean
}) {
    const { shop } = usePage<Shared>().props
    const name = (key: string) => 'variants[' + index + '][' + key + ']'
    const price = (key: 'selling_price' | 'discount_price' | 'cost', label: string) => (
        <label>
            {label} ({region().currency})
            <input
                name={name(key)}
                type="number"
                step={currencyStep()}
                min={key === 'cost' ? 0 : currencyStep()}
                max={major(999999999)}
                required={key === 'selling_price'}
                defaultValue={frame?.[key] != null ? major(frame[key]) : ''}
            />
        </label>
    )
    const size = (
        key: 'lens_width' | 'lens_height' | 'bridge_width' | 'temple_length' | 'frame_width',
        label: string,
        min: number,
        max: number,
        required = true,
    ) => (
        <label>
            {shop.dimensions[key] || label} (mm)
            <input
                type="number"
                min={min}
                max={max}
                name={name(key)}
                required={required}
                defaultValue={frame?.[key] ?? ''}
            />
        </label>
    )
    return (
        <>
            {frame && <input type="hidden" name={name('id')} value={frame.id} />}
            <div className="grid-fields">
                <label>
                    SKU
                    <input name={name('sku')} defaultValue={frame?.sku} required maxLength={40} />
                </label>
                <label>
                    Barcode
                    <input name={name('barcode')} defaultValue={frame?.barcode || ''} />
                </label>
                <label>
                    Finish
                    <input name={name('finish')} defaultValue={frame?.finish} required />
                </label>
                <Choice field={fields.color_name} name={name('color_name')} value={frame?.color_name} />
                <label>
                    Swatch
                    <input type="color" name={name('color')} defaultValue={frame?.color || '#123cdc'} />
                </label>
                {!accessory && (
                    <>
                        <Choice field={fields.size} name={name('size')} value={frame?.size} />
                        <label>
                            Lens group
                            <select name={name('sun')} defaultValue={frame?.sun ? '1' : '0'}>
                                <option value="0">Optical</option>
                                <option value="1">Sun</option>
                            </select>
                        </label>
                        <label>
                            Lens type
                            <input name={name('lens_type')} defaultValue={frame?.lens_type || ''} />
                        </label>
                        <label>
                            Lens color
                            <input name={name('lens_color')} defaultValue={frame?.lens_color || ''} />
                        </label>
                        {size('lens_width', 'Lens width', 20, 100)}
                        {size('bridge_width', 'Bridge width', 1, 50)}
                        {size('temple_length', 'Temple length', 100, 220)}
                        {size('frame_width', 'Overall width', 60, 220, false)}
                        {size('lens_height', 'Lens height', 10, 100, false)}
                        <label>
                            Fit notes
                            <input name={name('fit_note')} defaultValue={frame?.fit_note || ''} />
                        </label>
                    </>
                )}
            </div>
            <div className="grid-fields">
                {costs && price('cost', 'Cost')}
                {price('selling_price', 'Selling price')}
                {price('discount_price', 'Discount price')}
                <label>
                    Availability
                    <select name={name('available')} defaultValue={frame?.available === false ? '0' : '1'}>
                        <option value="1">Enabled</option>
                        <option value="0">Disabled</option>
                    </select>
                </label>
            </div>
        </>
    )
}

function Editor({
    editing: p,
    fields,
    branch,
    can,
}: {
    editing: ManagedProduct | null
    fields: Field[]
    branch: number
    can: (key: string) => boolean
}) {
    const [category, setCategory] = useState(p?.category || '')
    const accessory = /^accessor(y|ies)$/i.test(category)
    const [denomination] = useState(() => ({ currency: region().currency, precision: region().precision }))
    const [variants, setVariants] = useState(
        () =>
            p?.variants.map((item) => ({
                key: String(item.id),
                frame: item as ManagedVariant | undefined,
            })) || [{ key: 'first', frame: undefined }],
    )
    const map = Object.fromEntries(fields.map((field) => [field.key, field]))
    const [slug, setSlug] = useState(p?.slug || '')
    const [manual, setManual] = useState(!!p)
    const publish = p?.status !== 'published' || can('products.publish')
    const editable = publish && can(p ? 'products.update' : 'products.create')
    const savePath = '/admin/catalog' + (p ? '/' + p.id : '')
    const [dirty, setDirty] = useState(false)
    const [pending, setPending] = useState(false)
    useUnsavedChanges(dirty, savePath)
    function status(next: string) {
        if (pending) return
        if (
            next === 'archived' &&
            !window.confirm(
                'Archive this product and remove all its variants from the shop? Existing orders will be kept.',
            )
        )
            return
        router.post(
            '/admin/catalog/' + p!.id + '/status',
            { branch_id: branch, status: next },
            { preserveState: 'errors', onStart: () => setPending(true), onFinish: () => setPending(false) },
        )
    }
    return (
        <>
            <div className="actions">
                <Link className="btn secondary" href="/admin/catalog">
                    <ArrowLeft size={17} />
                    Catalogue
                </Link>
                {p && <strong>{p.status.toUpperCase()}</strong>}
                {p?.status === 'draft' && can('products.publish') && (
                    <button className="btn" disabled={pending} onClick={() => status('published')}>
                        Publish saved draft
                    </button>
                )}
                {p &&
                    can('products.archive') &&
                    (p.status === 'archived' ? (
                        <button className="btn secondary" disabled={pending} onClick={() => status('draft')}>
                            Return to draft
                        </button>
                    ) : (
                        <button className="btn danger" disabled={pending} onClick={() => status('archived')}>
                            Archive
                        </button>
                    ))}
            </div>
            {pending && <p role="status">Updating product…</p>}
            {dirty && (
                <p className="muted">
                    Unsaved product details. Save before changing visibility or updating galleries.
                </p>
            )}
            {editable && (
                <Form
                    method="post"
                    className="stack"
                    action={savePath}
                    onInput={() => setDirty(true)}
                    onStart={() => setPending(true)}
                    onFinish={() => setPending(false)}
                    options={{ preserveState: 'errors' }}
                    transform={(data) => {
                        for (const v of data.variants as Record<string, string | number>[]) {
                            for (const key of ['selling_price', 'discount_price', 'cost'])
                                if (v[key]) {
                                    try {
                                        v[key] = minor(String(v[key]), denomination)
                                    } catch {
                                        v[key] = 'Invalid amount'
                                    }
                                }
                        }
                        return {
                            ...data,
                            branch_id: branch,
                            ...denomination,
                            variants: (data.variants as Record<string, string | number>[]).map((v) =>
                                accessory ? { ...v, sun: false } : v,
                            ),
                        }
                    }}
                >
                    {({ errors, processing }) => (
                        <>
                            <section className="panel stack">
                                <h2>1 · Product details</h2>
                                <p className="muted">
                                    This catalogue is shared by all branches. Save new products as drafts
                                    before adding media.
                                </p>
                                <div className="grid-fields">
                                    <label>
                                        Name
                                        <input
                                            name="name"
                                            required
                                            maxLength={80}
                                            defaultValue={p?.name}
                                            onChange={(e) => {
                                                if (!manual)
                                                    setSlug(
                                                        e.target.value
                                                            .toLowerCase()
                                                            .replace(/[^a-z0-9]+/g, '-')
                                                            .replace(/^-|-$/g, ''),
                                                    )
                                            }}
                                        />
                                    </label>
                                    <label>
                                        URL slug
                                        <input
                                            name="slug"
                                            required
                                            value={slug}
                                            onChange={(e) => {
                                                setManual(true)
                                                setSlug(e.target.value)
                                            }}
                                        />
                                    </label>
                                    <Choice field={map.brand} value={p?.brand} />
                                    <label>
                                        Manufacturer
                                        <input name="manufacturer" defaultValue={p?.manufacturer || ''} />
                                    </label>
                                    <Choice
                                        onSelect={setCategory}
                                        field={map.category}
                                        value={p?.category}
                                        required
                                    />
                                    <Choice field={map.collection} value={p?.collection} />
                                </div>
                                <label>
                                    Description
                                    <textarea
                                        name="description"
                                        required
                                        rows={4}
                                        maxLength={1800}
                                        defaultValue={p?.description}
                                    />
                                </label>
                            </section>
                            <section className="panel stack">
                                <h2>2 · {accessory ? 'Specifications' : 'Frame and lenses'}</h2>
                                <div className="grid-fields">
                                    {!accessory && (
                                        <Choice field={map.silhouette} value={p?.silhouette} required />
                                    )}
                                    <Choice field={map.material} value={p?.material} required />
                                    {!accessory && (
                                        <>
                                            <label>
                                                Prescription compatibility
                                                <select
                                                    name="prescription"
                                                    defaultValue={
                                                        p?.prescription == null
                                                            ? ''
                                                            : p.prescription
                                                              ? '1'
                                                              : '0'
                                                    }
                                                >
                                                    <option value="">Unspecified</option>
                                                    <option value="1">Compatible</option>
                                                    <option value="0">Incompatible</option>
                                                </select>
                                            </label>
                                            <label>
                                                UV protection
                                                <input name="uv" defaultValue={p?.uv || ''} />
                                            </label>
                                        </>
                                    )}
                                    <label>
                                        Warranty
                                        <input name="warranty" defaultValue={p?.warranty || ''} />
                                    </label>
                                    {fields
                                        .filter((f) => f.key.startsWith('custom_'))
                                        .map((f) => (
                                            <Choice
                                                key={f.id}
                                                field={f}
                                                name={'specifications[' + f.key + ']'}
                                                value={p?.specifications[f.key]}
                                            />
                                        ))}
                                </div>
                            </section>
                            <h2>3 · Variants and pricing</h2>
                            {variants.map(({ key, frame }, index) => (
                                <section className="panel stack" key={key}>
                                    <div className="actions">
                                        <h3>{frame?.sku || 'New variant'}</h3>
                                        {frame?.branch_units !== undefined && (
                                            <span className="muted">
                                                {frame.branch_units} available at this branch
                                            </span>
                                        )}
                                        {!frame && variants.length > 1 && (
                                            <button
                                                type="button"
                                                className="btn secondary"
                                                onClick={() =>
                                                    setVariants(variants.filter((v) => v.key !== key))
                                                }
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                    <VariantInputs
                                        frame={frame}
                                        fields={map}
                                        index={index}
                                        accessory={accessory}
                                        costs={can('products.view_cost')}
                                    />
                                </section>
                            ))}
                            <FormFeedback busy={processing} pending="Saving product…" errors={errors} />
                            <div className="actions">
                                <button
                                    type="button"
                                    className="btn secondary"
                                    onClick={() => {
                                        setDirty(true)
                                        setVariants([
                                            ...variants,
                                            { key: crypto.randomUUID(), frame: undefined },
                                        ])
                                    }}
                                >
                                    <Plus size={16} /> Add variant
                                </button>
                                <button className="btn" disabled={processing || pending}>
                                    {p ? 'Save product' : 'Save draft'}
                                </button>
                            </div>
                        </>
                    )}
                </Form>
            )}
            {p && (
                <>
                    <h2>{editable ? '4 · ' : ''}Preview and media</h2>
                    <div className="actions">
                        {p.variants.map((v) => (
                            <Link
                                key={v.id}
                                className="btn secondary"
                                href={'/admin/catalog/preview/' + v.id}
                            >
                                <Eye size={16} /> Preview {v.sku}
                            </Link>
                        ))}
                    </div>
                    {can('media.manage') &&
                        publish &&
                        p.variants.map((v) => <GalleryEditor key={v.id} frame={v} branch={branch} />)}
                </>
            )}
        </>
    )
}

export default function Catalog({ products, fields, editing, creating, search }: Props) {
    const { workspace, errors } = usePage<Shared>().props
    const branch = workspace!.branch_id!
    const can = (permission: string) => workspace!.permissions.includes(permission)
    const title = editing?.name || (creating ? 'Add product' : 'Product catalogue')
    return (
        <div className="desk stack">
            <ShopHead title={title} />
            <h1>{title}</h1>
            {errors.status && <p role="alert">{errors.status}</p>}
            {editing || creating ? (
                <Editor
                    key={editing?.id || 'new'}
                    editing={editing}
                    fields={fields}
                    branch={branch}
                    can={can}
                />
            ) : (
                <>
                    {can('products.create') && (
                        <div className="actions">
                            <Link className="btn" href="/admin/catalog?new=1">
                                <Plus size={17} />
                                Add product
                            </Link>
                        </div>
                    )}
                    <Form className="actions" action="/admin/catalog" method="get">
                        <label>
                            Search products
                            <input placeholder="Brand or SKU" name="q" defaultValue={search.q || ''} />
                        </label>
                        <label>
                            Visibility
                            <select name="status" defaultValue={search.status || ''}>
                                <option value="">All products</option>
                                <option value="draft">Draft</option>
                                <option value="published">Published</option>
                                <option value="archived">Archived</option>
                            </select>
                        </label>
                        <button className="btn secondary">Filter</button>
                    </Form>
                    <div className="catalog-list">
                        {products.data.map((p) => (
                            <Link href={'/admin/catalog?edit=' + p.id} key={p.id}>
                                <span className="eyebrow">{p.status}</span>
                                <strong>{p.name}</strong>
                                <span>{[p.brand, p.category, p.material].filter(Boolean).join(' · ')}</span>
                                <span className="small muted">
                                    {p.variants_count} {p.variants_count === 1 ? 'variant' : 'variants'}
                                </span>
                            </Link>
                        ))}
                    </div>
                    {!products.data.length && <p className="panel">No matching products.</p>}
                    <div className="actions">
                        {products.prev_page_url && (
                            <Link className="btn secondary" href={products.prev_page_url}>
                                Previous
                            </Link>
                        )}
                        {products.next_page_url && (
                            <Link className="btn secondary" href={products.next_page_url}>
                                Next
                            </Link>
                        )}
                    </div>
                    {(can('attributes.manage') || can('categories.manage')) && (
                        <>
                            <h2>Catalogue fields</h2>
                            <p className="muted">
                                Add Accessories to Category to sell non-optical items. Removing a choice keeps
                                the existing specification until the product is edited.
                            </p>
                            {fields
                                .filter((f) =>
                                    can(f.key === 'category' ? 'categories.manage' : 'attributes.manage'),
                                )
                                .map((f) => (
                                    <FieldEditor key={f.id} field={f} branch={branch} />
                                ))}
                            {can('attributes.manage') && <FieldEditor branch={branch} />}
                        </>
                    )}
                </>
            )}
        </div>
    )
}
