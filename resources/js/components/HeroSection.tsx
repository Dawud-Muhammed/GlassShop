import '../../css/campaign.css'
import { useEffect, useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import gsap from 'gsap'
import { usePage } from '@inertiajs/react'
import type { Shared } from '../types'
import type { createRing } from '../optics/ring'

export function HeroSection() {
    const {
        shop: { hero },
    } = usePage<Shared>().props
    const customWidth = Math.max(...hero.map((line) => line.length))
    const root = useRef<HTMLElement>(null)

    useEffect(() => {
        const section = root.current!
        const motion = gsap.matchMedia()
        motion.add('(prefers-reduced-motion: no-preference)', () => {
            const model = section.querySelectorAll('.campaign__model')
            const glint = section.querySelector('.campaign__light')
            const image = section.querySelector<HTMLImageElement>('.campaign__ring img')!
            const canvas = section.querySelector('canvas')!
            const backdrop = section.querySelector<HTMLImageElement>('.campaign__blue')!
            gsap.from(section.querySelectorAll('.campaign h1 > span, .campaign__cta'), {
                y: 10.5,
                opacity: 0.2,
                duration: 0.56,
                stagger: 0.075,
                ease: 'power3.out',
                clearProps: 'opacity,transform',
            })
            gsap.fromTo(glint, { xPercent: -72 }, { xPercent: 72, duration: 4, ease: 'sine.inOut' })
            const point = { x: 0, y: 0 }
            let ring: ReturnType<typeof createRing> | undefined
            let disposed = false
            const move = (x: number, y: number) => {
                gsap.to(model, { xPercent: x * 0.65, yPercent: y * 0.35, duration: 0.95, overwrite: true })
                gsap.to(point, {
                    x,
                    y,
                    duration: 1.15,
                    overwrite: true,
                    onUpdate: () => ring?.draw(point.x, point.y),
                })
            }
            const track = (e: PointerEvent) => {
                if (e.pointerType !== 'mouse') return
                const box = section.getBoundingClientRect()
                move(
                    (2 * (e.clientX - box.left)) / box.width - 1,
                    (2 * (e.clientY - box.top)) / box.height - 1,
                )
            }
            const rest = () => move(0, 0)
            const enable = async () => {
                try {
                    await Promise.all([image.decode(), backdrop.decode()])
                    if (disposed || !window.WebGL2RenderingContext) return
                    const { createRing } = await import('../optics/ring')
                    if (!disposed) {
                        ring = createRing(canvas, image, backdrop)
                        ring?.draw(point.x, point.y)
                    }
                } catch {
                    // The static layer remains visible when decoding or WebGL fails.
                }
            }
            // Keep the first paint and touch-only devices free of WebGL startup cost.
            if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
                section.addEventListener('pointermove', enable, { once: true })
                section.addEventListener('pointermove', track, { passive: true })
                section.addEventListener('pointerleave', rest)
            }
            return () => {
                disposed = true
                section.removeEventListener('pointermove', enable)
                section.removeEventListener('pointermove', track)
                section.removeEventListener('pointerleave', rest)
                gsap.killTweensOf(point)
                gsap.killTweensOf(model)
                gsap.set(model, { clearProps: 'transform' })
                ring?.dispose()
            }
        })
        return () => motion.revert()
    }, [])

    return (
        <section className="campaign" ref={root} aria-labelledby="campaign-headline" data-surface="ink">
            <img className="campaign__blue" src="/hero/metallic-blue.webp" alt="" fetchPriority="high" />
            <div className="campaign__light" aria-hidden="true" />
            {/* The same portrait is clipped on either side of the foreground arc. */}
            <img className="campaign__model campaign__shoulder" src="/hero/model.webp" alt="" />
            <div className="campaign__ring" aria-hidden="true">
                <img src="/hero/glass-ring.webp" alt="" />
                <canvas />
            </div>
            <img
                className="campaign__model"
                src="/hero/model.webp"
                alt="Smiling woman wearing round tortoiseshell glasses"
                fetchPriority="high"
            />
            <div className="campaign__copy">
                <h1
                    id="campaign-headline"
                    style={
                        customWidth > 14
                            ? { transformOrigin: 'left center', transform: 'scale(' + 14 / customWidth + ')' }
                            : undefined
                    }
                >
                    <span>{hero[0]} </span>
                    <span>{hero[1]} </span>
                    <span>
                        {hero[2].replace(/\.$/, '')}
                        <i>.</i>
                    </span>
                </h1>
                <a className="campaign__cta" href="#collection">
                    Shop frames <ArrowRight aria-hidden="true" />
                </a>
            </div>
        </section>
    )
}
