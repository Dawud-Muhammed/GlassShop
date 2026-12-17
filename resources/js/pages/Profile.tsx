import { Link, useForm, usePage } from '@inertiajs/react'
import { KeyRound, MonitorOff, UserRound } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import type { Shared } from '../types'

function Security({ sessions = false }: { sessions?: boolean }) {
    const form = useForm({ current_password: '', password: '', password_confirmation: '' })
    return (
        <form
            className="panel stack"
            onSubmit={(e) => {
                e.preventDefault()
                form.post(sessions ? '/account/sessions' : '/account/password', {
                    preserveScroll: true,
                    onFinish: () => form.reset(),
                })
            }}
        >
            <h2 className="actions">
                {sessions ? <MonitorOff /> : <KeyRound />}
                {sessions ? 'Other sessions' : 'Change password'}
            </h2>
            <p>
                {sessions
                    ? 'Sign out on every other device. This session will stay open.'
                    : 'Use at least 12 characters. Changing your password signs you out elsewhere.'}
            </p>
            <div className="grid-fields">
                <label>
                    Current password
                    <input
                        type="password"
                        autoComplete="current-password"
                        required
                        value={form.data.current_password}
                        onChange={(e) => form.setData('current_password', e.target.value)}
                    />
                </label>
                {!sessions &&
                    (['password', 'password_confirmation'] as const).map((key) => (
                        <label key={key}>
                            {key === 'password' ? 'New password' : 'Confirm password'}
                            <input
                                name={key}
                                type="password"
                                required
                                minLength={12}
                                maxLength={72}
                                autoComplete="new-password"
                                value={form.data[key]}
                                onChange={(e) => form.setData(key, e.target.value)}
                            />
                        </label>
                    ))}
            </div>
            {Object.values(form.errors).map((error, index) => (
                <p role="alert" key={index}>
                    {error}
                </p>
            ))}
            <div>
                <button className="btn secondary" disabled={form.processing}>
                    {sessions ? 'Sign out other devices' : 'Update password'}
                </button>
            </div>
        </form>
    )
}

function Verification({ verified }: { verified: boolean }) {
    const form = useForm({ code: '' })
    return (
        <section className="panel stack">
            <h2>Email verification</h2>
            {verified ? (
                <p>Your sign-in email is verified.</p>
            ) : (
                <>
                    <p>
                        Request an eight-digit code at your sign-in address. Each new code replaces the
                        previous one and expires after 15 minutes.
                    </p>
                    <div>
                        <button
                            className="btn secondary"
                            disabled={form.processing}
                            onClick={() => form.post('/account/email/send', { preserveScroll: true })}
                        >
                            Email me a code
                        </button>
                    </div>
                    <form
                        className="actions"
                        onSubmit={(e) => {
                            e.preventDefault()
                            form.post('/account/email/verify', {
                                preserveScroll: true,
                                onFinish: () => form.reset(),
                            })
                        }}
                    >
                        <label>
                            Verification code
                            <input
                                autoComplete="one-time-code"
                                inputMode="numeric"
                                pattern="[0-9]{8}"
                                maxLength={8}
                                required
                                value={form.data.code}
                                onChange={(e) => form.setData('code', e.target.value)}
                            />
                        </label>
                        <button className="btn" disabled={form.processing}>
                            Verify email
                        </button>
                    </form>
                    {form.errors.code && <p role="alert">{form.errors.code}</p>}
                </>
            )}
        </section>
    )
}

export default function Profile({
    phone,
    verified,
    canVerifyEmail,
}: {
    phone?: string
    verified: boolean
    canVerifyEmail: boolean
}) {
    const {
        auth: { user },
    } = usePage<Shared>().props
    const form = useForm({ name: user!.name, phone: phone ?? '' })
    return (
        <div className="desk stack">
            <ShopHead title="Account" />
            <div className="actions">
                <h1>Account settings</h1>
                <Link className="btn secondary" href={user!.role === 'customer' ? '/orders' : '/admin'}>
                    {user!.role === 'customer' ? 'My orders' : 'Shop desk'}
                </Link>
            </div>
            <form
                className="panel stack"
                onSubmit={(e) => {
                    e.preventDefault()
                    form.post('/account/profile')
                }}
            >
                <h2 className="actions">
                    <UserRound />
                    Profile
                </h2>
                <div className="grid-fields">
                    <label>
                        Full name
                        <input
                            autoComplete="name"
                            required
                            maxLength={100}
                            value={form.data.name}
                            onChange={(e) => form.setData('name', e.target.value)}
                        />
                    </label>
                    <label>
                        Phone
                        <input
                            type="tel"
                            autoComplete="tel"
                            maxLength={32}
                            value={form.data.phone}
                            onChange={(e) => form.setData('phone', e.target.value)}
                        />
                    </label>
                    <label>
                        Sign-in email
                        <input readOnly value={user!.email} />
                    </label>
                </div>
                <div>
                    <button className="btn" disabled={form.processing || !form.isDirty}>
                        Save profile
                    </button>
                </div>
            </form>
            {Object.values(form.errors).map((message) => (
                <p role="alert" key={message}>
                    {message}
                </p>
            ))}
            {verified || canVerifyEmail ? (
                <Verification verified={verified} />
            ) : (
                <p className="panel">This sample email address cannot receive verification codes.</p>
            )}
            <Security />
            <Security sessions />
        </div>
    )
}
