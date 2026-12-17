import { afterEach, describe, expect, it, vi } from 'vitest'
import { prepareOutput, waitForGpu } from './pipeline'

function driver() {
    let now = 0
    const frames = new Map<number, FrameRequestCallback>()
    let next = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        frames.set(++next, callback)
        return next
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
    async function advance(ms: number) {
        now += ms
        for (const [id, callback] of Array.from(frames)) {
            frames.delete(id)
            callback(now)
        }
        await Promise.resolve()
    }
    const poll = vi.fn().mockReturnValue(1)
    const release = vi.fn()
    const draw = vi.fn()
    const gl = {
        TIMEOUT_EXPIRED: 0,
        ALREADY_SIGNALED: 1,
        CONDITION_SATISFIED: 2,
        isContextLost: () => false,
        fenceSync: () => ({}),
        clientWaitSync: poll,
        deleteSync: release,
        flush: vi.fn(),
        getUniformLocation: () => null,
        uniform1f: vi.fn(),
        uniform2f: vi.fn(),
        uniform3f: vi.fn(),
        uniform4f: vi.fn(),
        activeTexture: vi.fn(),
        bindTexture: vi.fn(),
        viewport: vi.fn(),
        enable: vi.fn(),
        disable: vi.fn(),
        scissor: vi.fn(),
        drawArrays: draw,
    } as unknown as WebGL2RenderingContext
    const controller = new AbortController()
    const fallback = vi.fn()
    const warm = (automatic: boolean) =>
        prepareOutput(gl, {} as WebGLProgram, { back: null, front: null }, controller.signal, {
            automatic,
            fallback,
        })
    return { gl, controller, fallback, draw, warm, advance, frames, poll, release }
}

describe('Glass GPU queue', () => {
    afterEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
    })
    it('uses zero-timeout fences and stops immediately when the renderer unmounts', async () => {
        const { gl, controller, advance, frames, poll, release } = driver()
        poll.mockReturnValue(0)
        const waiting = waitForGpu(gl, controller.signal, 100)
        await advance(16)
        expect(poll).toHaveBeenCalledWith(expect.anything(), 0, 0)
        expect(frames.size).toBe(1)
        controller.abort()
        expect(await waiting).toBe(false)
        expect(frames.size).toBe(0)
        expect(release).toHaveBeenCalledOnce()
    })
    it('leaves the button in CSS mode if automatic warm-up is slow', async () => {
        const { warm, advance, frames, fallback, draw } = driver()
        const loading = warm(true)
        await advance(80)
        expect(await loading).toBeNull()
        expect(fallback).toHaveBeenCalledWith('budget')
        expect(draw).toHaveBeenCalledOnce()
        expect(frames.size).toBe(0)
    })
    it('never copies before a fence or after the motion has ended', async () => {
        const { warm, advance, frames, poll, draw } = driver()
        const loading = warm(true)
        await advance(16)
        await advance(16)
        const output = await loading
        expect(draw).toHaveBeenCalledTimes(2)
        expect(output?.compact).toBe(false)
        const copy = vi.fn()
        const next = vi.fn()
        poll.mockReturnValueOnce(0)
        const pending = output!.present(copy, next)
        await advance(16)
        expect(output!.pending).toBe(true)
        expect(copy).not.toHaveBeenCalled()
        await advance(16)
        await pending
        expect(copy).toHaveBeenCalledOnce()
        const stale = output!.present(copy, next)
        output!.invalidate()
        await advance(16)
        await stale
        expect(copy).toHaveBeenCalledOnce()
        expect(output!.pending).toBe(false)
        expect(frames.size).toBe(0)
    })
})
