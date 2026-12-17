import { prepareGlassEngine } from './vendor/engine'
import { watchFrameBudget } from './frame-budget'
export { GlassLens } from './vendor/glass-lens'

// The real WebGL canvas is detached. GlassLens copies its output into one
// pointer-transparent 2D canvas over the buttons while the selection travels.
export async function start(signal: AbortSignal, automatic: boolean, fallback: (reason: string) => void) {
    const canvas = document.createElement('canvas')
    const started = performance.now()
    const gl = canvas.getContext('webgl2', {
        alpha: true,
        preserveDrawingBuffer: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        failIfMajorPerformanceCaveat: automatic,
    })
    if (!gl) return false
    // Request this before any draw is queued. Asking for a new extension
    // during teardown can wait for a busy graphics process.
    const release = gl.getExtension('WEBGL_lose_context')
    canvas.addEventListener('webglcontextlost', () => fallback('context'), { signal })
    signal.addEventListener(
        'abort',
        () => {
            if (!gl.isContextLost()) release?.loseContext()
        },
        { once: true },
    )

    if (automatic && performance.now() - started > 32) {
        fallback('budget')
        return false
    }
    if (!(await prepareGlassEngine(gl, signal, { automatic, fallback })) || signal.aborted) return false
    if (automatic) watchFrameBudget(signal, () => fallback('budget'))
    return true
}
