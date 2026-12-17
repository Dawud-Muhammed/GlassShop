import { ShopHead as Head } from '../components/ShopHead'
import { Link, useForm, usePage } from '@inertiajs/react'
import { ArrowRight, Eye, EyeOff, ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui/Primitives'
import { copy } from '../copy'
import type { Shared } from '../types'

export default function Account({ register, staff = false }: { register: boolean; staff?: boolean }) {
    const { bagCount, shop, hostedDemo } = usePage<Shared>().props
    const { data, setData, errors, processing, post, reset } = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
    })
    const [visible, setVisible] = useState(false)
    const create = 'Create account'
    const label = staff ? 'Staff sign-in' : register ? create : copy.navSignIn
    const fields = [
        { key: 'name', label: 'Full name', autoComplete: 'name', max: 100 },
        { key: 'email', label: 'Email address', autoComplete: 'email', max: 254 },
        {
            key: 'password',
            label: 'Password',
            autoComplete: register ? 'new-password' : 'current-password',
            max: register ? 72 : 255,
        },
        {
            key: 'password_confirmation',
            label: 'Confirm password',
            autoComplete: 'new-password',
            max: 72,
        },
    ] as const

    return (
        <section className="auth-page wrap slab">
            <Head title={label} />
            <div className="auth-card">
                <div className="auth-portrait" aria-hidden="true" />
                <div className="auth-content">
                    <div>
                        <h1>
                            {label}
                            <span aria-hidden="true">.</span>
                        </h1>
                        {staff && <p className="small muted">For invited staff and shop owners.</p>}
                        {hostedDemo && !staff && (
                            <p className="small muted">
                                Demo shop. Use a fictional name, a test inbox you control and a unique
                                password. Never send money or share sensitive details.
                            </p>
                        )}
                        {!staff && bagCount > 0 && (
                            <p className="auth-bag-note small">
                                <ShoppingCart size={17} />
                                {`Your selection (${bagCount}) will stay in your bag.`}
                            </p>
                        )}
                    </div>
                    <form
                        className="form-fields"
                        aria-busy={processing}
                        onSubmit={(e) => {
                            e.preventDefault()
                            post(staff ? '/staff/login' : register ? '/register' : '/login', {
                                onError: () => {
                                    requestAnimationFrame(() =>
                                        document
                                            .querySelector<HTMLInputElement>('.auth-card [aria-invalid=true]')
                                            ?.focus(),
                                    )
                                },
                                onFinish: () => reset('password', 'password_confirmation'),
                            })
                        }}
                    >
                        {fields.map(({ key, label, autoComplete, max }) => {
                            const password = key === 'password'
                            const secret = password || key === 'password_confirmation'
                            if (!register && (key === 'name' || key === 'password_confirmation')) return null

                            return (
                                <div className="purchase-field" key={key}>
                                    <label htmlFor={key}>{label}</label>
                                    <div className="auth-input">
                                        <input
                                            id={key}
                                            name={key}
                                            required
                                            type={
                                                secret && !visible
                                                    ? 'password'
                                                    : key === 'email'
                                                      ? 'email'
                                                      : 'text'
                                            }
                                            autoComplete={autoComplete}
                                            value={data[key]}
                                            maxLength={max}
                                            minLength={password && register ? 10 : 1}
                                            aria-invalid={Boolean(errors[key])}
                                            aria-describedby={
                                                errors[key]
                                                    ? key + '-error'
                                                    : password && register
                                                      ? 'password-hint'
                                                      : undefined
                                            }
                                            onChange={(e) => setData(key, e.target.value)}
                                        />
                                        {password && (
                                            <button
                                                className="luma-icon-btn"
                                                type="button"
                                                aria-label="Show password"
                                                aria-pressed={visible}
                                                onClick={() => setVisible(!visible)}
                                            >
                                                {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                                            </button>
                                        )}
                                    </div>
                                    {password && register && (
                                        <span className="small muted" id="password-hint">
                                            Use at least 10 characters.
                                        </span>
                                    )}
                                    {errors[key] && (
                                        <span role="alert" className="luma-field-err" id={key + '-error'}>
                                            {errors[key]}
                                        </span>
                                    )}
                                </div>
                            )
                        })}

                        <Button type="submit" full disabled={processing}>
                            {processing ? 'Please wait…' : label}
                            <ArrowRight size={19} />
                        </Button>
                    </form>
                    {!register && (
                        <Link className="small under" href="/forgot-password">
                            Forgot password?
                        </Link>
                    )}
                    {staff ? (
                        <Link className="small under" href="/login">
                            Customer sign-in
                        </Link>
                    ) : (
                        <p className="auth-switch small">
                            {register ? 'Already registered?' : `New to ${shop.name}?`}{' '}
                            <Link href={register ? '/login' : '/register'} className="under">
                                {register ? copy.navSignIn : create}
                            </Link>
                        </p>
                    )}
                </div>
            </div>
        </section>
    )
}
