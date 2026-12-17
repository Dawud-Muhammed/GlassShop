import gsap from 'gsap'
import type { createRing } from '../optics/ring'

export function portraitMotion(section: HTMLElement) {
    const motion = gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)', () => {
        const model = section.querySelectorAll('.campaign__model')
        const glint = section.querySelector('.campaign__light')
        const image = section.querySelector<HTMLImageElement>('.campaign__ring img')!
        const canvas = section.querySelector('canvas')!
        const backdrop = section.querySelector<HTMLImageElement>('.campaign__blue')!
        gsap.fromTo(glint, { xPercent: -72 }, { xPercent: 72, duration: 0.16, ease: 'sine.inOut' })
        const point = { x: 0, y: 0 }
        let ring: ReturnType<typeof createRing> | undefined
        let disposed = false
        const move = (x: number, y: number) => {
            gsap.to(model, { xPercent: x * 0.65, yPercent: y * 0.35, duration: 0.15, overwrite: true })
            gsap.to(point, {
                x,
                y,
                duration: 0.16,
                overwrite: true,
                onUpdate: () => ring?.draw(point.x, point.y),
            })
        }
        const track = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse') return
            const box = section.getBoundingClientRect()
            move((2 * (e.clientX - box.left)) / box.width - 1, (2 * (e.clientY - box.top)) / box.height - 1)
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
}
