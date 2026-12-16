import { Link, useForm } from '@inertiajs/react'
import { ShopHead } from '../components/ShopHead'
import { Button } from '../components/ui/Primitives'

export default function AccessLink({ mode }: { mode: 'activate' | 'reset' | 'forgot' }) {
    const form = useForm({
        email: '',
        password: '',
        password_confirmation: '',
        token: window.location.hash.slice(1),
    })
    const forgot = mode === 'forgot'
    const activate = mode === 'activate'
    const title = activate ? 'Join the team' : forgot ? 'Forgot password?' : 'Reset password'
    return (
        <section className="auth-page wrap slab">
            <ShopHead title={title} />
            <div className="auth-card">
                <div className="auth-portrait" aria-hidden="true" />
                <div className="auth-content">
                    <h1>{title}</h1>
                    <p>
                        {forgot
                            ? 'We’ll send a private link to your sign-in email.'
                            : 'Enter the address that received your link and choose a password of at least 12 characters.'}
                    </p>
                    <form
                        className="form-fields"
                        onSubmit={(event) => {
                            event.preventDefault()
                            form.post(
                                activate
                                    ? '/staff/activate'
                                    : forgot
                                      ? '/forgot-password'
                                      : '/reset-password',
                                { onFinish: () => form.reset('password', 'password_confirmation') },
                            )
                        }}
                    >
                        <label className="purchase-field">
                            Email address
                            <input
                                name="email"
                                type="email"
                                autoComplete="email"
                                required
                                value={form.data.email}
                                onChange={(e) => form.setData('email', e.target.value)}
                            />
                        </label>
                        {!forgot &&
                            (['password', 'password_confirmation'] as const).map((key) => (
                                <label key={key} className="purchase-field">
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
                        {Object.values(form.errors).map((error, index) => (
                            <p key={index} role="alert" className="luma-field-err">
                                {error}
                            </p>
                        ))}
                        <Button type="submit" full disabled={form.processing}>
                            {form.processing
                                ? 'Please wait…'
                                : activate
                                  ? 'Activate account'
                                  : forgot
                                    ? 'Send reset link'
                                    : 'Change password'}
                        </Button>
                    </form>
                    <Link href={activate ? '/staff/login' : '/login'} className="under small">
                        Return to sign-in
                    </Link>
                </div>
            </div>
        </section>
    )
}
