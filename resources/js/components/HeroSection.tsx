import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import type { Shared } from '../types'

export function HeroSection() {
    const {
        shop: { hero, heroUrl, name },
    } = usePage<Shared>().props
    const lines = hero.filter(Boolean)
    const width = Math.max(...lines.map((line) => [...line].length))
    const copy = (
        <div className="campaign__copy">
            <h1
                id="campaign-headline"
                className={width > 13 ? 'campaign__long' : undefined}
                style={
                    heroUrl && width > 14
                        ? { transformOrigin: 'left center', transform: 'scale(' + 14 / width + ')' }
                        : undefined
                }
            >
                {lines.map((line, index) => (
                    <span key={index}>
                        {index === lines.length - 1 ? (
                            <>
                                {line.replace(/\.+$/, '')}
                                <i>.</i>
                            </>
                        ) : (
                            line + ' '
                        )}
                    </span>
                ))}
            </h1>
            <a className="campaign__cta" href="#collection">
                Shop frames <ArrowUpRight aria-hidden="true" />
            </a>
        </div>
    )

    // Uploaded portraits retain the composition and motion they were prepared for.
    if (heroUrl)
        return (
            <PortraitCampaign src={heroUrl} name={name}>
                {copy}
            </PortraitCampaign>
        )

    return (
        <section className="campaign campaign--showroom wrap" aria-labelledby="campaign-headline">
            <picture>
                <source
                    media="(width < 520px), (max-aspect-ratio: 11/20)"
                    srcSet="/hero/showroom-mobile.webp"
                    width={941}
                    height={1672}
                />
                <img
                    className="campaign__scene"
                    src="/hero/showroom.webp"
                    width={1672}
                    height={941}
                    alt="Two people wearing round glasses and sunglasses choosing frames together at a white display counter"
                    fetchPriority="high"
                />
            </picture>
            {copy}
        </section>
    )
}

function PortraitCampaign({ src, name, children }: { src: string; name: string; children: ReactNode }) {
    const root = useRef<HTMLElement>(null)

    useEffect(() => {
        const section = root.current!
        if (
            !matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)')
                .matches ||
            matchMedia('(prefers-reduced-transparency:reduce)').matches ||
            (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
        )
            return
        let stopped = false
        let dispose: (() => void) | undefined
        import('./portraitMotion')
            .then(({ portraitMotion }) => {
                if (!stopped) dispose = portraitMotion(section)
            })
            .catch(() => {
                /* The hero is fully functional without motion. */
            })
        return () => {
            stopped = true
            dispose?.()
        }
    }, [])

    return (
        <section className="campaign" ref={root} aria-labelledby="campaign-headline" data-surface="ink">
            <img className="campaign__blue" src="/hero/metallic-blue.webp" alt="" fetchPriority="high" />
            <div className="campaign__light" aria-hidden="true" />
            {/* The same portrait is clipped on either side of the foreground arc. */}
            <img className="campaign__model campaign__shoulder" src={src} alt="" />
            <div className="campaign__ring" aria-hidden="true">
                <img src="/hero/glass-ring.webp" alt="" />
                <canvas />
            </div>
            <img className="campaign__model" src={src} alt={name + ' campaign'} fetchPriority="high" />
            {children}
        </section>
    )
}
