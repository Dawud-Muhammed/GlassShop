import '../css/fonts.css'
import '../css/tokens.css'
import '../css/app.css'
import '../css/store.css'
import '../css/purchase.css'
import '../css/desk.css'
import '../css/campaign.css'
import '../css/release.css'
import { setRegion, type Shared } from './types'
import { createInertiaApp, router } from '@inertiajs/react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, type ReactNode } from 'react'
import Layout, { loadWorkspace } from './Layout'

const pages = import.meta.glob('./pages/*.tsx')

function VisitProgress() {
    const [notice, setNotice] = useState('')
    useEffect(() => {
        const reset = router.on('start', () => setNotice(''))
        const error = router.on('exception', (event) => {
            if (!navigator.onLine || event.detail.exception.message.includes('Network Error')) {
                event.preventDefault()
                setNotice('Connection interrupted. Reconnect and check the current status before retrying.')
            }
        })
        const invalid = router.on('invalid', (event) => {
            const messages: Record<number, string> = {
                403: 'Your access or working branch changed. Check your branch and reopen the page.',
                404: 'This link or item is no longer available. Return to the catalogue to refresh your selection.',
                413: 'This upload is too large. Choose a smaller file and try again.',
                419: 'Your session expired. Sign in again to continue.',
                429: 'Too many attempts. Wait a moment before trying again.',
                500: 'The shop could not process this request. Check the latest status before trying again.',
                503: 'The shop is temporarily unavailable. Try again shortly.',
            }
            const message = messages[event.detail.response.status]
            if (message) {
                event.preventDefault()
                setNotice(message)
            }
        })
        return () => {
            reset()
            error()
            invalid()
        }
    }, [])
    const [pending, setPending] = useState('')
    const [dialog, setDialog] = useState<HTMLDialogElement | null>(null)
    useEffect(() => {
        let active = 0
        const start = router.on('start', ({ detail: { visit } }) => {
            if (visit.prefetch || !visit.showProgress) return
            active++
            setPending(visit.method === 'get' ? 'Loading…' : 'Submitting…')
        })
        const progress = router.on('progress', ({ detail: { progress } }) => {
            if (active && progress?.percentage != null)
                setPending(
                    progress.percentage < 100
                        ? 'Uploading ' + progress.percentage + '%'
                        : 'Processing upload…',
                )
        })
        const finish = router.on('finish', ({ detail: { visit } }) => {
            if (visit.prefetch || !visit.showProgress) return
            if (--active === 0) setPending('')
        })
        const offline = () =>
            setNotice('You are offline. Reconnect and check the latest status before retrying.')
        window.addEventListener('offline', offline)
        return () => {
            start()
            progress()
            finish()
            window.removeEventListener('offline', offline)
        }
    }, [])
    useEffect(() => {
        if (!pending && !notice) return
        const sync = () =>
            setDialog(
                document.activeElement?.closest<HTMLDialogElement>('dialog[open]') ??
                    document.querySelector<HTMLDialogElement>('dialog[open]'),
            )
        sync()
        document.addEventListener('close', sync, true)
        document.addEventListener('toggle', sync, true)
        return () => {
            document.removeEventListener('close', sync, true)
            document.removeEventListener('toggle', sync, true)
        }
    }, [pending, notice])
    if (!pending && !notice) return null
    const feedback = notice ? (
        <div role="alert" className="visit-error">
            <span>{notice}</span>
            <a href="/account" className="under">
                Account
            </a>
            <button type="button" onClick={() => setNotice('')}>
                Dismiss
            </button>
        </div>
    ) : (
        <div className="visit-progress" role="status">
            {pending}
        </div>
    )
    return createPortal(feedback, dialog?.open && dialog.isConnected ? dialog : document.body)
}

// Start staff navigation alongside a cold workspace route. Other entries,
// including customer orders, never fetch the staff tools.
const initialWorkspace = location.pathname.startsWith('/admin')
    ? loadWorkspace().catch(() => undefined)
    : undefined

createInertiaApp({
    progress: false,
    resolve: async (name) => {
        const page = (await pages[`./pages/${name}.tsx`]()) as {
            default: { layout?: ((page: ReactNode) => ReactNode) | null }
        }
        if (initialWorkspace) await initialWorkspace
        if (page.default.layout === undefined) {
            page.default.layout = (child) => <Layout>{child}</Layout>
        }
        return page
    },
    setup({ el, App, props }) {
        setRegion(props.initialPage.props.shop as Shared['shop'])
        router.on('navigate', ({ detail }) => setRegion(detail.page.props.shop as Shared['shop']))
        createRoot(el).render(
            <>
                <VisitProgress />
                <App {...props} />
            </>,
        )
    },
})
