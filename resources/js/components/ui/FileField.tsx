import { useEffect, useId, useRef, useState } from 'react'
import { FileText, LockKeyhole, Upload, X } from 'lucide-react'

const formats = {
    document: { types: ['image/jpeg', 'image/png', 'application/pdf'], label: 'JPEG, PNG or PDF', mb: 5 },
    brand: { types: ['image/jpeg', 'image/png', 'image/webp'], label: 'JPEG, PNG or WebP', mb: 2 },
    qr: { types: ['image/jpeg', 'image/png'], label: 'JPEG or PNG', mb: 2 },
}

interface FileFieldProps {
    name: string
    label: string
    kind: keyof typeof formats
    value: File | null
    onChange: (file: File | null) => void
    disabled?: boolean
    required?: boolean
    hint?: string
    error?: string
}

// Preview images on the device. Never embed a user-supplied PDF or send files to a preview service.
function Thumbnail({ file }: { file: File }) {
    const [src, setSrc] = useState('')
    useEffect(() => {
        const url = URL.createObjectURL(file)
        setSrc(url)
        return () => URL.revokeObjectURL(url)
    }, [file])
    return src ? (
        <img
            src={src}
            alt="Selected image preview"
            width={156}
            height={116}
            style={{ objectFit: 'contain' }}
        />
    ) : null
}

export function FileField({
    name,
    label,
    kind,
    value,
    onChange,
    disabled,
    required,
    hint,
    error,
}: FileFieldProps) {
    const id = useId()
    const input = useRef<HTMLInputElement>(null)
    const [warning, setWarning] = useState('')
    const [show, setShow] = useState(false)
    const format = formats[kind]
    const message = warning || error
    const accept = (files: FileList | null) => {
        if (!files?.length || disabled) return
        const file = files[0]
        if (
            files.length !== 1 ||
            !format.types.includes(file.type) ||
            !file.size ||
            file.size > format.mb * 1024 * 1024
        ) {
            const warning = 'Choose one ' + format.label + ' file up to ' + format.mb + ' MB.'
            setWarning(warning + (value ? ' Your previous selection is still available.' : ''))
            if (input.current) {
                const previous = new DataTransfer()
                if (value) previous.items.add(value)
                input.current.files = previous.files
                input.current.setCustomValidity(warning)
            }
            return
        }
        setWarning('')
        setShow(false)
        input.current?.setCustomValidity('')
        onChange(file)
    }
    // Keep native validity and FormData consistent for drops and external camera capture.
    useEffect(() => {
        const node = input.current
        if (!node || (node.files?.[0] ?? null) === value) return
        const files = new DataTransfer()
        if (value) files.items.add(value)
        node.files = files.files
    }, [value, warning])
    return (
        <div className="stack file-field">
            <label
                className="gallery-upload"
                htmlFor={id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                    e.preventDefault()
                    accept(e.dataTransfer.files)
                }}
            >
                <Upload size={18} aria-hidden="true" />
                <span>{label}</span>
                <small className="muted" id={id + '-hint'}>
                    {format.label} · up to {format.mb} MB. Drop a file here or choose one. {hint}
                </small>
                <input
                    id={id}
                    name={name}
                    type="file"
                    aria-label={label}
                    accept={format.types.join(',')}
                    disabled={disabled}
                    required={required}
                    aria-invalid={!!message}
                    aria-describedby={id + '-hint' + (message ? ' ' + id + '-error' : '')}
                    onChange={(e) => accept(e.currentTarget.files)}
                />
            </label>
            {kind === 'document' && (
                <small>
                    <LockKeyhole aria-hidden="true" size={16} /> Private file · encrypted when saved.
                </small>
            )}
            {message && (
                <p role="alert" id={id + '-error'}>
                    {message}{' '}
                    {warning && (
                        <button
                            className="under"
                            type="button"
                            onClick={() => {
                                input.current?.setCustomValidity('')
                                setWarning('')
                                input.current?.focus()
                            }}
                        >
                            {value ? 'Keep previous file' : 'Dismiss'}
                        </button>
                    )}
                </p>
            )}
            {value && (
                <>
                    <div className="actions">
                        <span>
                            <FileText aria-hidden="true" size={16} /> {value.name} ·{' '}
                            {Math.ceil(value.size / 1024)} KB
                        </span>
                        {value.type !== 'application/pdf' && kind === 'document' && (
                            <button
                                className="btn secondary"
                                type="button"
                                aria-expanded={show}
                                onClick={() => setShow(!show)}
                            >
                                {show ? 'Hide preview' : 'Preview image'}
                            </button>
                        )}
                        <button
                            className="btn secondary"
                            type="button"
                            disabled={disabled}
                            onClick={() => input.current?.click()}
                        >
                            Replace file
                        </button>
                        <button
                            className="btn secondary"
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                                setWarning('')
                                setShow(false)
                                input.current?.setCustomValidity('')
                                onChange(null)
                                input.current?.focus()
                            }}
                        >
                            <X aria-hidden="true" size={16} /> Remove file
                        </button>
                    </div>
                    {(kind === 'qr' || (kind === 'document' && show && value.type.startsWith('image/'))) && (
                        <Thumbnail file={value} />
                    )}
                </>
            )}
        </div>
    )
}
