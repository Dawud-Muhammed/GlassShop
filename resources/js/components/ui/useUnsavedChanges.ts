import { router } from '@inertiajs/react'
import { useEffect } from 'react'

// Leave drafts in memory. Never persist private attachments or financial forms in browser storage.
export function useUnsavedChanges(dirty: boolean, savePath?: string) {
    useEffect(() => {
        if (!dirty) return
        const confirm = (event: BeforeUnloadEvent) => event.preventDefault()
        window.addEventListener('beforeunload', confirm)
        const unsubscribe = router.on('before', (event) => {
            const { method, url } = event.detail.visit
            if (
                (method === 'get' || (savePath && url.pathname !== savePath)) &&
                !window.confirm('This action will discard unsaved changes. Continue?')
            ) {
                event.preventDefault()
            }
        })
        return () => {
            window.removeEventListener('beforeunload', confirm)
            unsubscribe()
        }
    }, [dirty, savePath])
}
