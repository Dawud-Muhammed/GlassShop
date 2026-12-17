// A low percentile keeps a missed refresh from doubling our estimate of the
// display interval. Keep the fastest estimate while the interaction continues.
export function frameBudget(start: number) {
    let previous = start
    let interval = Infinity
    let misses = 0
    const frames: number[] = []
    return (time: number) => {
        if (time <= previous) return false
        frames.push(time - previous)
        previous = time
        const elapsed = time - start
        if (elapsed < 1000) return false

        frames.sort((a, b) => a - b)
        interval = Math.min(interval, Math.max(4, frames[Math.floor(frames.length / 10)]))
        const expected = Math.round(elapsed / interval)
        misses = (expected - frames.length) * 10 > expected ? misses + 1 : 0
        start = time
        frames.length = 0
        return misses >= 2
    }
}

// Sample only active input bursts. No idle heartbeat, input values or persistent timings.
export function watchFrameBudget(signal: AbortSignal, downgrade: () => void) {
    let frame = 0
    let until = 0
    let overBudget: ReturnType<typeof frameBudget> | undefined
    function stop() {
        cancelAnimationFrame(frame)
        frame = 0
        overBudget = undefined
    }
    function sample(now: number) {
        if (document.hidden || now > until) return stop()
        overBudget ??= frameBudget(now)
        if (overBudget(now)) {
            stop()
            downgrade()
            return
        }
        frame = requestAnimationFrame(sample)
    }
    function active() {
        if (document.hidden) return
        until = performance.now() + 250
        if (!frame) frame = requestAnimationFrame(sample)
    }
    for (const type of [
        'pointerdown',
        'pointermove',
        'pointerup',
        'keydown',
        'input',
        'wheel',
        'scroll',
        'touchmove',
    ]) {
        window.addEventListener(type, active, { signal, capture: true, passive: true })
    }
    document.addEventListener('visibilitychange', stop, { signal })
    signal.addEventListener('abort', stop, { once: true })
}
