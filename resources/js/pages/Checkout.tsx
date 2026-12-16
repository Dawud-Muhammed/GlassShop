import { Link, useForm, usePage } from '@inertiajs/react'
import { useEffect, useRef, useState } from 'react'
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Camera,
    Check,
    FileUp,
    HelpCircle,
    LockKeyhole,
    MapPin,
    Ruler,
    ShieldCheck,
    Trash2,
} from 'lucide-react'
import { ShopHead as Head } from '../components/ShopHead'
import { Button, Modal, Price } from '../components/ui/Primitives'
import { FrameArt } from '../FrameArt'
import { copy } from '../copy'
import { type BagItem, money, type Shared } from '../types'
import {
    analyzeImageSharpness,
    type BlurAnalysis,
    type ManualRxValues,
    renderManualRxPng,
} from '../utils/blurCheck'

type Step = 0 | 1 | 2 | 3

type Branch = { id: number; name: string; address: string | null; hours: string | null }

const LENS_CHOICES = [
    { id: 'frame-only', title: 'Frame only', note: 'Demo lenses. Choose lenses in the shop.' },
    { id: 'single-vision', title: 'Single vision', note: 'Distance or reading lenses, quoted after review.' },
    { id: 'blue-filter', title: 'Screen & UV filter', note: 'Anti-reflective CR-39 lenses coated in-house.' },
    { id: 'sun-rx', title: 'Polarized prescription', note: '85% tinted UV400 sun lenses.' },
]

const EMPTY_RX: ManualRxValues = {
    odSph: '',
    odCyl: '',
    odAxis: '',
    odAdd: '',
    osSph: '',
    osCyl: '',
    osAxis: '',
    osAdd: '',
    pd: '63',
    notes: '',
}

const EYES = [
    { id: 'od', label: 'Right eye (OD)', examples: ['-1.25', '-0.50', '90', '+1.25'] },
    { id: 'os', label: 'Left eye (OS)', examples: ['-1.50', '-0.25', '85', '+1.25'] },
] as const

function PickupGuide({ onClose }: { onClose: () => void }) {
    return (
        <Modal title="Measuring your pupillary distance (PD)" onClose={onClose}>
            <div className="pd-guide">
                <p>Pupillary distance is the distance in millimetres between the centers of your pupils.</p>
                <ol>
                    <li>
                        Stand 20 cm in front of a mirror holding a millimetre ruler flat against your brow.
                    </li>
                    <li>
                        Close your right eye and align the 0 mm mark directly under the center of your left
                        pupil.
                    </li>
                    <li>
                        Look straight ahead, open your right eye, and read the millimetre line centered under
                        your right pupil.
                    </li>
                </ol>
                <p className="muted small">
                    Unsure? Bring your prescription and ask the optician to confirm your PD at pickup.
                </p>
            </div>
        </Modal>
    )
}

type ChoiceProps = {
    name: string
    value: string
    selected: string
    onSelect: (value: string) => void
    title: string
    description: string
}

function Choice({ name, value, selected, onSelect, title, description }: ChoiceProps) {
    return (
        <label className="choice-card">
            <input
                type="radio"
                name={name}
                value={value}
                checked={selected === value}
                onChange={() => onSelect(value)}
            />
            <span>
                <strong>{title}</strong>
                <span className="muted small">{description}</span>
            </span>
        </label>
    )
}

export default function Checkout({
    items,
    token,
    branches,
}: {
    items: BagItem[]
    token: string
    branches: Branch[]
}) {
    const { auth, shop, success } = usePage<Shared>().props

    const form = useForm({
        name: auth.user?.name || '',
        phone: '',
        branch_id: String(branches[0]?.id ?? ''),
        fulfillment: 'pickup',
        address: '',
        token,
        prescription: null as File | null,
    })
    const { data, setData, errors, processing, progress } = form

    const [step, setStep] = useState<Step>(0)
    const [lensChoice, setLensChoice] = useState('frame-only')
    const [rxMode, setRxMode] = useState<'upload' | 'manual'>('upload')
    const [manualRx, setManualRx] = useState<ManualRxValues>(EMPTY_RX)
    const [dragOver, setDragOver] = useState(false)
    const [blurCheck, setBlurCheck] = useState<BlurAnalysis | null>(null)
    const [showPdGuide, setShowPdGuide] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const cameraInputRef = useRef<HTMLInputElement>(null)
    const stepper = useRef<HTMLElement>(null)
    const stepHeading = useRef<HTMLHeadingElement>(null)
    const previousStep = useRef<Step>(0)

    const subtotal = items.reduce((sum, item) => sum + item.frame.price * item.quantity, 0)
    const phoneValid = /^\+?(?:[ ()-]*[0-9]){7,15}[ ()-]*$/.test(data.phone.trim())
    const activeBranch = branches.find((b) => String(b.id) === data.branch_id)
    const canReview = Boolean(
        activeBranch &&
        data.name.trim() &&
        phoneValid &&
        (data.fulfillment === 'pickup' || data.address.trim()),
    )
    const activeLens = LENS_CHOICES.find((l) => l.id === lensChoice) || LENS_CHOICES[0]
    const manualEntered =
        rxMode === 'manual' && (manualRx.odSph || manualRx.osSph || manualRx.odCyl || manualRx.osCyl)
    const steps = [
        { idx: 0, label: copy.stepItems, short: 'Items', title: 'Your frames' },
        { idx: 1, label: copy.stepRx, short: 'Lenses', title: copy.stepRx },
        { idx: 2, label: copy.stepPickup, short: 'Details', title: 'Contact & fulfillment' },
        { idx: 3, label: copy.stepReview, short: 'Review', title: 'Review your order' },
    ] as const

    useEffect(() => {
        if (previousStep.current !== step) {
            stepHeading.current?.focus({ preventScroll: true })
            stepper.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
            previousStep.current = step
        }
    }, [step])

    useEffect(() => {
        const file = data.prescription
        if (!file) return
        let active = true
        analyzeImageSharpness(file).then((analysis) => {
            if (active) setBlurCheck(analysis)
        })
        return () => {
            active = false
        }
    }, [data.prescription])

    function handleFileSelect(file: File | null) {
        setData('prescription', file)
        setBlurCheck(null)
        form.clearErrors('prescription')
        if (fileInputRef.current) fileInputRef.current.value = ''
        if (cameraInputRef.current) cameraInputRef.current.value = ''
    }

    async function submitOrder(e: React.FormEvent) {
        e.preventDefault()
        if (step !== 3 || processing) return
        if (!canReview) {
            setStep(2)
            return
        }

        let fileToUpload = data.prescription
        if (!fileToUpload && manualEntered) {
            fileToUpload = await renderManualRxPng(manualRx, data.name, shop.name)
            if (!fileToUpload) {
                form.setError(
                    'prescription',
                    'Could not prepare your prescription. Please attach a file or try again.',
                )
                setStep(1)
                return
            }
        }

        form.transform((payload) => ({ ...payload, lens: lensChoice, prescription: fileToUpload }))
        form.post('/orders', {
            forceFormData: true,
            onError: (errs) => {
                if (errs.name || errs.phone || errs.branch_id || errs.address || errs.fulfillment) setStep(2)
                else if (errs.prescription) setStep(1)
                else setStep(3)
            },
        })
    }

    return (
        <section className="wrap slab purchase-page checkout-page">
            <Head title={copy.checkoutTitle} />
            <Link href="/bag" className="back-link">
                <ArrowLeft size={17} /> Edit bag
            </Link>
            {success && (
                <p role="status" className="small muted">
                    {success}
                </p>
            )}
            <div className="checkout-top">
                <h1>{copy.checkoutTitle}</h1>
            </div>

            <nav ref={stepper} className="checkout-stepper" aria-label="Checkout steps">
                {steps.map(({ idx, label, short }) => (
                    <button
                        key={idx}
                        type="button"
                        className={`stepper-item ${step > idx ? 'is-done' : ''}`}
                        aria-label={label}
                        aria-current={step === idx ? 'step' : undefined}
                        disabled={processing}
                        onClick={() => setStep(idx)}
                    >
                        <span className="stepper-num tabular">
                            {step > idx ? <Check size={16} /> : idx + 1}
                        </span>
                        <span className="stepper-label">{label}</span>
                        <span className="stepper-short">{short}</span>
                    </button>
                ))}
            </nav>

            <form className="split-layout" onSubmit={submitOrder} aria-busy={processing}>
                <div className="checkout-panel">
                    <h2 ref={stepHeading} tabIndex={-1}>
                        {steps[step].title}
                    </h2>
                    {step === 0 && (
                        <ul className="checkout-items">
                            {items.map(({ frame, quantity }) => (
                                <li key={frame.id} className="checkout-item-row">
                                    <div className="bag-thumb">
                                        <FrameArt shape={frame.shape} color={frame.color} sun={frame.sun} />
                                    </div>
                                    <div>
                                        <strong>{frame.name}</strong>
                                        <p className="muted small">
                                            {frame.sku} · {frame.finish} · {frame.fit} mm · Qty {quantity}
                                        </p>
                                    </div>
                                    <Price amount={money(frame.price * quantity)} />
                                </li>
                            ))}
                        </ul>
                    )}

                    {step === 1 && (
                        <>
                            <div className="lens-grid" role="group" aria-label="Lens option">
                                {LENS_CHOICES.map((opt) => (
                                    <Choice
                                        key={opt.id}
                                        name="lens"
                                        value={opt.id}
                                        selected={lensChoice}
                                        onSelect={setLensChoice}
                                        title={opt.title}
                                        description={opt.note}
                                    />
                                ))}
                            </div>

                            <div className="rx-privacy-panel">
                                <div className="rx-privacy-head">
                                    <LockKeyhole size={23} />
                                    <div>
                                        <h3>{copy.rxPanelTitle}</h3>
                                        <p className="muted small">{copy.rxPrivacyNotice}</p>
                                    </div>
                                </div>

                                <div
                                    className="rx-mode-tabs"
                                    role="group"
                                    aria-label="Prescription entry method"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={rxMode === 'upload'}
                                        onClick={() => setRxMode('upload')}
                                    >
                                        Upload file
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={rxMode === 'manual'}
                                        onClick={() => setRxMode('manual')}
                                    >
                                        Enter manually
                                    </button>
                                </div>

                                {data.prescription && (
                                    <div className="rx-file-card">
                                        <div>
                                            <strong>{data.prescription.name}</strong>
                                            <span className="tabular small muted">
                                                {(data.prescription.size / 1024).toFixed(0)} KB
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            className="drawer__remove"
                                            onClick={() => handleFileSelect(null)}
                                            aria-label="Remove selected prescription file"
                                        >
                                            <Trash2 size={15} /> {copy.bagRemove}
                                        </button>
                                    </div>
                                )}

                                {rxMode === 'upload' ? (
                                    <>
                                        <div
                                            className={`rx-dropzone ${dragOver ? 'is-drag' : ''}`}
                                            onDragOver={(e) => {
                                                e.preventDefault()
                                                setDragOver(true)
                                            }}
                                            onDragLeave={() => setDragOver(false)}
                                            onDrop={(e) => {
                                                e.preventDefault()
                                                setDragOver(false)
                                                handleFileSelect(e.dataTransfer.files?.[0] || null)
                                            }}
                                        >
                                            <FileUp size={26} />
                                            <p className="small">Drop a JPEG, PNG or PDF here, up to 5 MB.</p>
                                            <div className="rx-dropzone-actions">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    onClick={() => fileInputRef.current?.click()}
                                                >
                                                    {data.prescription ? 'Replace file' : 'Choose file'}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    onClick={() => cameraInputRef.current?.click()}
                                                >
                                                    <Camera size={17} /> Take photo
                                                </Button>
                                            </div>
                                            <input
                                                ref={fileInputRef}
                                                type="file"
                                                hidden
                                                accept=".jpg,.jpeg,.png,.pdf"
                                                onChange={(e) =>
                                                    handleFileSelect(e.target.files?.[0] || null)
                                                }
                                            />
                                            <input
                                                ref={cameraInputRef}
                                                type="file"
                                                hidden
                                                accept="image/*"
                                                capture="environment"
                                                onChange={(e) =>
                                                    handleFileSelect(e.target.files?.[0] || null)
                                                }
                                            />
                                        </div>

                                        {blurCheck && (
                                            <div
                                                className={`rx-sharpness ${blurCheck.isBlurry ? 'is-blurry' : ''}`}
                                                role="status"
                                            >
                                                {blurCheck.isBlurry ? (
                                                    <>
                                                        <AlertTriangle size={18} />
                                                        <span>
                                                            Low sharpness (score {blurCheck.sharpnessScore}).
                                                            Check the SPH/CYL numbers or retake the photo in
                                                            daylight.
                                                        </span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <ShieldCheck size={18} />
                                                        <span>
                                                            Image looks clear ({blurCheck.width}×
                                                            {blurCheck.height}px).
                                                        </span>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <div className="rx-manual-grid">
                                        {data.prescription && (
                                            <p className="luma-alert luma-alert--err">
                                                Remove the attached file to submit manual values instead.
                                            </p>
                                        )}
                                        <div className="rx-manual-help small muted">
                                            <HelpCircle size={17} />
                                            <span>
                                                SPH = lens strength · CYL = astigmatism · AXIS = angle
                                                (1–180°) · ADD = reading boost · PD = pupil distance.
                                            </span>
                                        </div>

                                        {EYES.map(({ id, label, examples }) => (
                                            <fieldset key={id} className="rx-eye-row">
                                                <legend>{label}</legend>
                                                <div className="rx-inputs-4">
                                                    {(['Sph', 'Cyl', 'Axis', 'Add'] as const).map(
                                                        (type, index) => {
                                                            const key = `${id}${type}` as const
                                                            return (
                                                                <label className="purchase-field" key={key}>
                                                                    {type.toUpperCase()}
                                                                    <input
                                                                        placeholder={examples[index]}
                                                                        value={manualRx[key]}
                                                                        onChange={(e) =>
                                                                            setManualRx({
                                                                                ...manualRx,
                                                                                [key]: e.target.value,
                                                                            })
                                                                        }
                                                                    />
                                                                </label>
                                                            )
                                                        },
                                                    )}
                                                </div>
                                            </fieldset>
                                        ))}

                                        <div className="rx-pd-row">
                                            <label className="purchase-field">
                                                Pupillary distance (PD, mm)
                                                <input
                                                    placeholder="63"
                                                    value={manualRx.pd}
                                                    onChange={(e) =>
                                                        setManualRx({ ...manualRx, pd: e.target.value })
                                                    }
                                                />
                                            </label>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                onClick={() => setShowPdGuide(true)}
                                            >
                                                <Ruler size={17} /> How to measure PD
                                            </Button>
                                        </div>
                                    </div>
                                )}

                                {errors.prescription && (
                                    <p role="alert" className="luma-field-err">
                                        {errors.prescription}
                                    </p>
                                )}
                                <p className="small muted">
                                    Optional. You can also bring your prescription to the store.
                                </p>
                            </div>
                        </>
                    )}
                    {step === 2 && (
                        <>
                            {!branches.length && (
                                <p role="alert" className="luma-alert luma-alert--err">
                                    No branch can currently fill every item.{' '}
                                    <Link href="/bag">Edit your bag</Link>.
                                </p>
                            )}
                            <div className="lens-grid" role="group" aria-label="Fulfillment branch">
                                {branches.map((b) => (
                                    <Choice
                                        key={b.id}
                                        name="branch"
                                        value={String(b.id)}
                                        selected={data.branch_id}
                                        onSelect={(v) => setData('branch_id', v)}
                                        title={b.name}
                                        description={[b.address, b.hours].filter(Boolean).join(' · ')}
                                    />
                                ))}
                            </div>
                            <div className="lens-grid" role="group" aria-label="Fulfillment method">
                                <Choice
                                    name="fulfillment"
                                    value="pickup"
                                    selected={data.fulfillment}
                                    onSelect={(v) => setData('fulfillment', v)}
                                    title="Branch pickup"
                                    description={shop.pickup || 'Collect with your pickup code when ready.'}
                                />
                                {shop.delivery_enabled && (
                                    <Choice
                                        name="fulfillment"
                                        value="delivery"
                                        selected={data.fulfillment}
                                        onSelect={(v) => setData('fulfillment', v)}
                                        title="Owner-arranged delivery"
                                        description={
                                            shop.delivery ||
                                            'The shop will confirm fees and hand over to an authorized representative.'
                                        }
                                    />
                                )}
                            </div>
                            {data.fulfillment === 'delivery' && (
                                <label className="purchase-field">
                                    Delivery address
                                    <input
                                        maxLength={500}
                                        required
                                        autoComplete="street-address"
                                        value={data.address}
                                        onChange={(e) => setData('address', e.target.value)}
                                    />
                                </label>
                            )}
                            {(errors.branch_id || errors.fulfillment || errors.address) && (
                                <p role="alert" className="luma-field-err">
                                    {errors.branch_id || errors.fulfillment || errors.address}
                                </p>
                            )}
                            <div className="form-fields">
                                <label className="purchase-field">
                                    Full name
                                    <input
                                        required
                                        maxLength={120}
                                        autoComplete="name"
                                        value={data.name}
                                        aria-invalid={Boolean(errors.name)}
                                        onChange={(e) => setData('name', e.target.value)}
                                    />
                                    {errors.name && (
                                        <span role="alert" className="luma-field-err">
                                            {errors.name}
                                        </span>
                                    )}
                                </label>
                                <div className="purchase-field">
                                    <label htmlFor="pickup-phone">Phone number (Ethiopia +251)</label>
                                    <div className="phone-verify-row">
                                        <input
                                            id="pickup-phone"
                                            required
                                            type="tel"
                                            placeholder="+251 91 000 0000"
                                            maxLength={30}
                                            autoComplete="tel"
                                            value={data.phone}
                                            aria-invalid={Boolean(errors.phone)}
                                            aria-describedby="phone-hint"
                                            onChange={(e) => setData('phone', e.target.value)}
                                        />
                                    </div>
                                    <span id="phone-hint" className="small muted">
                                        Use 7–15 digits.
                                    </span>
                                    {errors.phone && (
                                        <span role="alert" className="luma-field-err">
                                            {errors.phone}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </>
                    )}

                    {step === 3 && (
                        <>
                            <dl className="checkout-specs">
                                <div>
                                    <dt>Branch</dt>
                                    <dd>{activeBranch?.name || 'Choose a branch'}</dd>
                                </div>
                                <div>
                                    <dt>Fulfillment</dt>
                                    <dd>
                                        {data.fulfillment === 'delivery'
                                            ? 'Owner-arranged delivery · ' + data.address
                                            : 'Branch pickup'}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Contact</dt>
                                    <dd>
                                        {data.name} ·{' '}
                                        <span className="tabular">{data.phone || 'Phone required'}</span>{' '}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Lens preference</dt>
                                    <dd>{activeLens.title}</dd>
                                </div>
                                <div>
                                    <dt>Prescription</dt>
                                    <dd>
                                        {data.prescription
                                            ? data.prescription.name
                                            : manualEntered
                                              ? `Manual Rx (${manualRx.odSph || '0.00'} / ${manualRx.osSph || '0.00'}, PD ${manualRx.pd} mm)`
                                              : 'Bring to store'}
                                    </dd>
                                </div>
                            </dl>

                            <div className="pay-notice-banner">
                                <MapPin size={20} />
                                <strong>
                                    {copy.nothingToPayPrefix} <Price amount={money(subtotal)} />{' '}
                                    {copy.nothingToPaySuffix}
                                </strong>
                            </div>

                            {shop.policies && <p className="small muted">{shop.policies}</p>}
                            {!canReview && (
                                <p className="luma-alert luma-alert--err" role="alert">
                                    Choose your branch and complete your contact details before submitting.
                                </p>
                            )}
                            {Object.keys(errors).length > 0 && (
                                <div role="alert" className="luma-alert luma-alert--err">
                                    {errors.token ||
                                        errors.name ||
                                        errors.phone ||
                                        errors.prescription ||
                                        Object.values(errors)[0]}
                                </div>
                            )}
                            {progress && (
                                <progress
                                    className="rx-progress"
                                    max={100}
                                    value={progress.percentage}
                                    aria-label="Upload progress"
                                />
                            )}
                        </>
                    )}

                    <div className="checkout-nav-row">
                        {step === 0 ? (
                            <Link href="/bag" className="luma-btn luma-btn--secondary">
                                Modify bag
                            </Link>
                        ) : (
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={processing}
                                onClick={() => setStep((step - 1) as Step)}
                            >
                                <ArrowLeft size={17} /> Back
                            </Button>
                        )}
                        {step === 3 ? (
                            <Button key="submit" type="submit" disabled={processing || !canReview}>
                                {processing ? copy.placingOrder : copy.placeOrder}
                            </Button>
                        ) : (
                            <Button
                                key="next"
                                type="button"
                                disabled={step === 2 && !canReview}
                                onClick={() => setStep((step + 1) as Step)}
                            >
                                {['Continue to lenses', 'Contact & fulfillment', 'Review request'][step]}
                                <ArrowRight size={18} />
                            </Button>
                        )}
                    </div>
                </div>

                <aside className="summary-card">
                    <h2>Order summary</h2>
                    <div className="summary-lines">
                        {items.map(({ frame, quantity }) => (
                            <div key={frame.id} className="line">
                                <span>
                                    {frame.name} × {quantity}
                                </span>
                                <Price amount={money(frame.price * quantity)} />
                            </div>
                        ))}
                    </div>
                    <div className="line total-row">
                        <span>Frame subtotal</span>
                        <Price amount={money(subtotal)} className="summary-total" />
                    </div>
                    <p className="small muted">{copy.vatIncluded}</p>
                </aside>
            </form>

            {showPdGuide && <PickupGuide onClose={() => setShowPdGuide(false)} />}
        </section>
    )
}
