import { Form, Link, usePage } from '@inertiajs/react'
import { ShopHead } from '../components/ShopHead'
import type { Shared } from '../types'
import '../../css/catalog.css'

type Props = {
    choices: { id: number; sku: string; name: string; finish: string; model: boolean }[]
    collections: string[]
}

export default function ShopSettings({ choices, collections }: Props) {
    const { workspace, shop, auth } = usePage<Shared>().props
    const can = (permission: string) => workspace!.permissions.includes(permission)
    const owner = auth.user?.role === 'owner'
    const fields = {
        addresses: 'Addresses',
        contacts: 'Phone and email',
        hours: 'Opening hours',
        about: 'About page',
        contact: 'Contact page',
        promotion: 'Collection announcement',
        pickup: 'Pickup instructions',
        delivery: 'Delivery options',
        policies: 'Business and refund policies',
    }
    return (
        <div className="desk stack">
            <ShopHead title="Business settings" />
            <h1>Business settings</h1>
            <p>These settings apply to the whole shop. Changes are visible immediately after saving.</p>
            {owner && (
                <div className="actions">
                    <Link className="btn secondary" href="/admin/payments">
                        Branch payment methods
                    </Link>
                </div>
            )}
            {can('settings.update') ? (
                <Form
                    className="panel stack"
                    action="/admin/branding"
                    method="post"
                    options={{ preserveScroll: true, preserveState: 'errors' }}
                >
                    {({ errors, processing }) => (
                        <>
                            <h2>Shop identity</h2>
                            <input type="hidden" name="branch_id" value={workspace!.branch_id!} />
                            <label>
                                Shop name
                                <input required name="name" defaultValue={shop.name} maxLength={40} />
                            </label>
                            <p className="muted">
                                Use a PNG, JPEG or WebP up to 2 MB and 2048 × 2048 pixels.
                            </p>
                            <div className="grid-fields">
                                {(['logo', 'icon'] as const).map((kind) => (
                                    <div className="stack" key={kind}>
                                        {shop[kind === 'logo' ? 'logoUrl' : 'iconUrl'] && (
                                            <img
                                                width={76}
                                                height={76}
                                                style={{ objectFit: 'contain', background: 'var(--cobalt)' }}
                                                alt={'Current ' + kind}
                                                src={shop[kind === 'logo' ? 'logoUrl' : 'iconUrl']!}
                                            />
                                        )}
                                        <label>
                                            {kind === 'logo' ? 'Logo' : 'Favicon'}
                                            <input
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                name={kind}
                                            />
                                        </label>
                                        <label className="catalog-choice">
                                            <input type="checkbox" name={'reset_' + kind} value="1" />
                                            Use default {kind}
                                        </label>
                                    </div>
                                ))}
                            </div>
                            {Object.keys(errors).length > 0 && (
                                <p role="alert">{Object.values(errors).join(' ')}</p>
                            )}
                            <div className="actions">
                                <button className="btn" disabled={processing}>
                                    Save identity
                                </button>
                            </div>
                        </>
                    )}
                </Form>
            ) : (
                <h2>{shop.name}</h2>
            )}
            {can('content.manage') ? (
                <Form
                    className="panel stack"
                    action="/admin/settings/content"
                    method="post"
                    options={{ preserveScroll: true, preserveState: 'errors' }}
                    transform={(data) => ({
                        ...data,
                        branch_id: workspace!.branch_id,
                        socials: String(data.socials)
                            .split('\n')
                            .map((v) => v.trim())
                            .filter(Boolean),
                    })}
                >
                    {({ errors, processing }) => (
                        <>
                            <h2>Storefront</h2>
                            <div className="grid-fields">
                                {shop.hero.map((line, i) => (
                                    <label key={i}>
                                        Hero line {i + 1}
                                        <input name="hero[]" required maxLength={18} defaultValue={line} />
                                    </label>
                                ))}
                            </div>
                            {owner && (
                                <label>
                                    3D spotlight below the hero
                                    <select name="featured_model" defaultValue={shop.featured_model || ''}>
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
                            <fieldset>
                                <legend>Show these products first</legend>
                                <div className="grid-fields">
                                    {choices.map((f) => (
                                        <label key={f.id} className="catalog-choice">
                                            <input
                                                type="checkbox"
                                                name="featured[]"
                                                defaultChecked={shop.featured.includes(f.id)}
                                                value={f.id}
                                            />
                                            {f.name} · {f.sku}
                                        </label>
                                    ))}
                                </div>
                                {!choices.length && <p>Publish a product to feature it here.</p>}
                            </fieldset>
                            {collections.length > 0 && (
                                <fieldset>
                                    <legend>Highlight collections</legend>
                                    <div className="grid-fields">
                                        {collections.map((item) => (
                                            <label key={item} className="catalog-choice">
                                                <input
                                                    type="checkbox"
                                                    name="collections[]"
                                                    defaultChecked={shop.collections.includes(item)}
                                                    value={item}
                                                />
                                                {item}
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                            )}
                            <h2>Contact and fulfilment</h2>
                            <label>
                                Owner-arranged delivery
                                <select
                                    name="delivery_enabled"
                                    defaultValue={shop.delivery_enabled ? '1' : '0'}
                                >
                                    <option value="1">Available</option>
                                    <option value="0">Unavailable</option>
                                </select>
                            </label>
                            <div className="grid-fields">
                                {Object.entries(fields).map(([key, label]) => (
                                    <label key={key}>
                                        {label}
                                        <textarea
                                            name={key}
                                            rows={4}
                                            defaultValue={shop[key as keyof typeof fields]}
                                        />
                                    </label>
                                ))}
                                <label>
                                    Social links, one HTTPS URL per line
                                    <textarea
                                        name="socials"
                                        rows={4}
                                        defaultValue={shop.socials.join('\n')}
                                    />
                                </label>
                            </div>
                            {Object.keys(errors).length > 0 && (
                                <p role="alert">{Object.values(errors).join(' ')}</p>
                            )}
                            <div className="actions">
                                <button className="btn" disabled={processing}>
                                    Save storefront
                                </button>
                            </div>
                        </>
                    )}
                </Form>
            ) : (
                <div className="panel stack">
                    {Object.entries(fields).map(([key, label]) => (
                        <div key={key}>
                            <strong>{label}</strong>
                            <p>{shop[key as keyof typeof fields] || 'Unspecified'}</p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
