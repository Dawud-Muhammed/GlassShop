import { router } from '@inertiajs/react'
import { useRef, useState } from 'react'

export function useFilter(path: string) {
    const sequence = useRef(0)
    const [pending, setPending] = useState<Record<string, string> | null>(null)
    const [errors, setErrors] = useState<Record<string, string>>({})
    function apply(filters: Record<string, string>) {
        const request = ++sequence.current
        setPending(filters)
        setErrors({})
        router.get(path, filters, {
            preserveState: 'errors',
            onError: (messages) => {
                if (request === sequence.current) setErrors(messages)
            },
            onFinish: () => {
                if (request === sequence.current) setPending(null)
            },
        })
    }
    return { pending, errors, apply }
}
