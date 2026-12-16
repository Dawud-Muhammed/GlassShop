import '../css/fonts.css'
import '../css/tokens.css'
import '../css/app.css'
import '../css/store.css'
import '../css/purchase.css'
import '../css/desk.css'
import { createInertiaApp, router } from '@inertiajs/react'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, type ReactNode } from 'react'
import Layout from './Layout'

const pages = import.meta.glob('./pages/*.tsx')

function VisitProgress() {
    const [loading, setLoading] = useState(false)
    useEffect(() => {
        let timer: number
        let active = 0
        const start = router.on('start', ({ detail: { visit } }) => {
            if (visit.showProgress && ++active === 1) {
                timer = window.setTimeout(() => setLoading(true), 250)
            }
        })
        const finish = router.on('finish', ({ detail: { visit } }) => {
            if (visit.showProgress && --active === 0) {
                window.clearTimeout(timer)
                setLoading(false)
            }
        })
        return () => {
            start()
            finish()
            window.clearTimeout(timer)
        }
    }, [])
    return loading ? (
        <div className="visit-progress" role="status">
            <span className="sr">Loading page</span>
        </div>
    ) : null
}

createInertiaApp({
    progress: false,
    resolve: async (name) => {
        const page = (await pages[`./pages/${name}.tsx`]()) as {
            default: { layout?: ((page: ReactNode) => ReactNode) | null }
        }
        if (page.default.layout === undefined) {
            page.default.layout = (child) => <Layout>{child}</Layout>
        }
        return page
    },
    setup({ el, App, props }) {
        createRoot(el).render(
            <>
                <VisitProgress />
                <App {...props} />
            </>,
        )
    },
})
