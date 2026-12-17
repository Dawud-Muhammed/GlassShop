import { useForm } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ArrowDown, ImagePlus, Trash2 } from 'lucide-react'
import type { Asset, ManagedVariant } from '../catalog'
import { ModelView } from './FrameGallery'
import { FormFeedback } from './ui/FormFeedback'
import { useUnsavedChanges } from './ui/useUnsavedChanges'

type Entry = Omit<Asset, 'id'> & { id?: number; file?: File }
const accept = 'image/png,image/jpeg,image/webp,video/mp4,video/webm,.glb,.gltf'
function entry(file: File): Entry {
    const kind = file.type.startsWith('image/') ? 'photo' : file.type.startsWith('video/') ? 'video' : 'model'
    return { file, kind, asset: URL.createObjectURL(file), alt: '', view: 'detail', cover: false }
}

export function GalleryEditor({ frame, branch }: { frame: ManagedVariant; branch: number }) {
    const local = useRef(new Set<string>())
    const [warning, setWarning] = useState('')
    const savePath = '/admin/catalog/media/' + frame.id
    const form = useForm({
        media: frame.media as Entry[],
        previous: frame.media.map((m) => m.asset).join(',') || 'none',
        branch_id: branch,
    })
    useUnsavedChanges(form.isDirty, savePath)
    useEffect(() => {
        const entries = local.current
        return () => entries.forEach((url) => URL.revokeObjectURL(url))
    }, [])
    const rows = form.data.media
    useEffect(() => {
        const used = new Set(rows.map((m) => m.asset))
        for (const url of local.current) {
            if (!used.has(url)) {
                URL.revokeObjectURL(url)
                local.current.delete(url)
            }
        }
    }, [rows])
    function update(i: number, change: Partial<Entry>) {
        form.setData(
            'media',
            rows.map((m, j) => (j === i ? { ...m, ...change } : change.cover ? { ...m, cover: false } : m)),
        )
    }
    function move(i: number, step: number) {
        const copy = rows.slice()
        copy.splice(i + step, 0, ...copy.splice(i, 1))
        form.setData('media', copy)
    }
    function add(files: FileList | null, index?: number) {
        if (!files?.length || form.processing) return
        const additions = Array.from(files)
        if (
            additions.some(
                (file) =>
                    !file.size || (!accept.split(',').includes(file.type) && !/\.gl(tf|b)$/i.test(file.name)),
            )
        ) {
            return setWarning(
                'Select non-empty photos, videos or embedded 3D files in a supported format. Your previous selection is unchanged.',
            )
        }
        const bytes = rows.reduce((total, m, i) => total + (i === index ? 0 : m.file?.size || 0), 0)
        if (
            additions.some((f) => f.size > 20 * 1024 * 1024) ||
            bytes + additions.reduce((sum, f) => sum + f.size, 0) > 48 * 1024 * 1024
        ) {
            return setWarning('Choose files up to 20 MB each and 48 MB per upload.')
        }
        if (index === undefined && rows.length + additions.length > 16)
            return setWarning('A gallery holds up to 16 views.')
        setWarning('')
        const added = additions.map(entry)
        added.forEach((e) => local.current.add(e.asset))
        if (index === undefined) form.setData('media', [...rows, ...added])
        else
            update(index, {
                ...added[0],
                alt: rows[index].alt,
                view: rows[index].view,
                cover: rows[index].cover && added[0].kind === 'photo',
            })
    }
    return (
        <form
            className="panel stack"
            onSubmit={(event) => {
                event.preventDefault()
                if (form.processing) return
                form.post(savePath, {
                    preserveScroll: true,
                    preserveState: 'errors',
                })
            }}
        >
            <h3>
                {frame.sku} · {frame.finish}
            </h3>
            <label
                className="gallery-upload"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                    e.preventDefault()
                    add(e.dataTransfer.files)
                }}
            >
                <ImagePlus aria-hidden="true" />
                Drop images, videos or 3D models here
                <input
                    type="file"
                    multiple
                    accept={accept}
                    onChange={(e) => {
                        add(e.currentTarget.files)
                        e.currentTarget.value = ''
                    }}
                />
                <span className="muted small">
                    PNG, JPEG, WebP, MP4, WebM or self-contained GLB and glTF 2.0. Up to 20 MB each, 48 MB per
                    upload and 16 views. Photos can be up to 24 megapixels. Gallery files become public when
                    the product is published.
                </span>
            </label>
            {warning && <p role="alert">{warning}</p>}
            {!rows.length && <p>No gallery views selected.</p>}
            {form.isDirty && <p className="muted">Unsaved gallery changes for {frame.sku}.</p>}
            <div className="gallery-editor">
                {rows.map((m, i) => {
                    const url = m.file ? m.asset : '/catalog-media/' + m.asset
                    return (
                        <article className="stack" key={m.asset}>
                            {m.kind === 'photo' ? (
                                <img className="catalog-photo" src={url} alt={m.alt} />
                            ) : m.kind === 'video' ? (
                                <video controls className="catalog-photo" src={url} />
                            ) : (
                                <ModelView url={url} alt={m.alt} />
                            )}
                            <label>
                                Alternative text
                                <input
                                    name={'media[' + i + '][alt]'}
                                    required
                                    maxLength={160}
                                    value={m.alt}
                                    onChange={(e) => update(i, { alt: e.target.value })}
                                />
                            </label>
                            <label>
                                View
                                <select
                                    name={'media[' + i + '][view]'}
                                    value={m.view}
                                    onChange={(e) => update(i, { view: e.target.value as Entry['view'] })}
                                >
                                    <option value="front">Front</option>
                                    <option value="side">Side</option>
                                    <option value="rear">Rear</option>
                                    <option value="detail">Detail</option>
                                </select>
                            </label>
                            {m.kind === 'photo' && (
                                <label className="catalog-choice">
                                    <input
                                        type="radio"
                                        name="cover"
                                        checked={m.cover}
                                        onChange={() => update(i, { cover: true })}
                                    />
                                    Cover photo
                                </label>
                            )}
                            <label>
                                Replace
                                <input
                                    name={'media[' + i + '][file]'}
                                    type="file"
                                    accept={accept}
                                    onChange={(e) => {
                                        add(e.currentTarget.files, i)
                                        e.currentTarget.value = ''
                                    }}
                                />
                            </label>
                            <div className="actions">
                                <button
                                    type="button"
                                    className="btn secondary"
                                    disabled={!i}
                                    aria-label="Move earlier"
                                    onClick={() => move(i, -1)}
                                >
                                    <ArrowUp size={17} />
                                </button>
                                <button
                                    type="button"
                                    className="btn secondary"
                                    disabled={i === rows.length - 1}
                                    aria-label="Move later"
                                    onClick={() => move(i, 1)}
                                >
                                    <ArrowDown size={17} />
                                </button>
                                <button
                                    type="button"
                                    className="btn danger"
                                    aria-label="Remove view"
                                    onClick={() =>
                                        form.setData(
                                            'media',
                                            rows.filter((_, j) => i !== j),
                                        )
                                    }
                                >
                                    <Trash2 size={17} />
                                </button>
                            </div>
                        </article>
                    )
                })}
            </div>
            <FormFeedback
                busy={form.processing}
                progress={form.progress?.percentage}
                pending="Saving gallery…"
                errors={form.errors}
            />
            <div className="actions">
                <button className="btn" disabled={form.processing || !form.isDirty}>
                    Save gallery
                </button>
            </div>
        </form>
    )
}
