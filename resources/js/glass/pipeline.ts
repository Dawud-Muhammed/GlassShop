export type RenderPolicy = { automatic: boolean; fallback: (reason: string) => void }

// A linked program can still have an expensive first draw. Never read the
// drawing buffer until the driver says it has finished the submitted work.
export function waitForGpu(gl: WebGL2RenderingContext, signal: AbortSignal, timeout: number) {
    if (signal.aborted || gl.isContextLost()) return Promise.resolve(false)
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!sync) return Promise.resolve(false)
    gl.flush()
    const deadline = performance.now() + timeout
    return new Promise<boolean>((resolve) => {
        let frame: number
        function cancel() {
            cancelAnimationFrame(frame)
            done(false)
        }
        function done(ready: boolean) {
            signal.removeEventListener('abort', cancel)
            if (!gl.isContextLost()) gl.deleteSync(sync)
            resolve(ready)
        }
        const poll = () => {
            if (signal.aborted || gl.isContextLost() || performance.now() > deadline) return done(false)
            const state = gl.clientWaitSync(sync, 0, 0)
            if (state === gl.TIMEOUT_EXPIRED) frame = requestAnimationFrame(poll)
            else done(state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED)
        }
        frame = requestAnimationFrame(poll)
        signal.addEventListener('abort', cancel, { once: true })
    })
}

export async function prepareOutput(
    gl: WebGL2RenderingContext,
    program: WebGLProgram,
    blank: { back: WebGLTexture | null; front: WebGLTexture | null },
    signal: AbortSignal,
    { automatic, fallback }: RenderPolicy,
) {
    // Use the actual linked program and texture units on the shared detached
    // context. No page content, DOM measurements or synchronous copy are needed.
    const u = (key: string) => gl.getUniformLocation(program, key)
    const textures = [blank.back, blank.front, blank.back]
    for (const [index, texture] of textures.entries()) {
        gl.activeTexture(gl.TEXTURE0 + index)
        gl.bindTexture(gl.TEXTURE_2D, texture)
    }
    gl.uniform2f(u('uSize'), 192, 80)
    gl.uniform2f(u('uCenter'), 96, 40)
    gl.uniform2f(u('uHalf'), 76, 22)
    gl.uniform4f(u('uCorners'), 22, 22, 22, 22)
    gl.uniform4f(u('uFieldCorners'), 22, 22, 22, 22)
    gl.uniform4f(u('uAroundBox'), 0, 0, 192, 80)
    gl.uniform3f(u('uSurface'), 1, 1, 1)
    gl.uniform1f(u('uUnit'), 1)
    gl.uniform1f(u('uDevicePx'), 1)
    gl.uniform1f(u('uTextured'), 1)
    gl.uniform1f(u('uBevel'), 16)
    gl.uniform1f(u('uShadowSoft'), 12)
    gl.uniform1f(u('uEdgeBand'), 1)
    gl.viewport(0, 0, 192, 80)
    gl.enable(gl.SCISSOR_TEST)
    let compact = false
    try {
        // Warm the pipeline on a few pixels, then submit a tab-sized workload.
        // The latter also catches slow devices with a cached compiled pipeline.
        for (const [width, height] of [
            [8, 8],
            [176, 64],
        ]) {
            const start = performance.now()
            gl.scissor((192 - width) / 2, (80 - height) / 2, width, height)
            gl.drawArrays(gl.TRIANGLES, 0, 3)
            // Keep CSS interactive until the submitted draw completes. Disposing
            // of a still-compiling context can itself stall the browser.
            if (!(await waitForGpu(gl, signal, 10000))) {
                if (!signal.aborted) fallback(gl.isContextLost() ? 'context' : automatic ? 'budget' : 'gpu')
                return null
            }
            const elapsed = performance.now() - start
            if (elapsed > (width === 8 ? 64 : 32)) compact = true
            if (compact && automatic) {
                fallback('budget')
                return null
            }
        }
    } finally {
        if (!gl.isContextLost()) gl.disable(gl.SCISSOR_TEST)
    }
    if (compact) {
        const root = document.documentElement
        root.dataset.glassDensity = 'compact'
        signal.addEventListener(
            'abort',
            () => {
                delete root.dataset.glassDensity
            },
            { once: true },
        )
    }

    // One lens uses this context. While the GPU works, the original buttons
    // still update and the engine coalesces the next draw to the current pose.
    let pending = false
    let generation = 0
    return {
        compact,
        get pending() {
            return pending
        },
        invalidate() {
            generation++
        },
        async present(copy: () => void, next: () => void) {
            const frame = generation
            pending = true
            try {
                const ready = await waitForGpu(gl, signal, automatic ? 100 : 300)
                if (signal.aborted) return
                if (!ready) return fallback(gl.isContextLost() ? 'context' : automatic ? 'budget' : 'gpu')
                if (frame === generation) copy()
                next()
            } catch {
                if (!signal.aborted) fallback('gpu')
            } finally {
                pending = false
            }
        },
    }
}
