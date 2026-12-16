export type HeroPhase = 'assembled' | 'explode' | 'reveal' | 'reassemble' | 'settle'

export interface PartTransform {
    x: number
    y: number
    z: number
    rotY: number
}

export interface HeroRigPose {
    progress: number
    phase: HeroPhase
    camera: {
        yawDeg: number
        pitchDeg: number
        distance: number
    }
    parts: {
        front: PartTransform
        lensL: PartTransform
        lensR: PartTransform
        hingeL: PartTransform
        hingeR: PartTransform
        templeL: PartTransform
        templeR: PartTransform
        padsL: PartTransform
        padsR: PartTransform
    }
    shadow: {
        scaleX: number
        scaleZ: number
        opacity: number
        blur: number
    }
    ui: {
        headlineOpacity: number
        headlineY: number
        captionIndex: 0 | 1 | 2 | 3
        captionOpacity: number
        hotspotsOpacity: number
        collectionProgress: number
    }
}

export const HERO_TIMELINE_LABELS = {
    assembled: 0.0,
    explode: 0.15,
    reveal: 0.45,
    reassemble: 0.57,
    settle: 0.82,
} as const

/** Frame width in Three.js scene millimetres */
export const FRAME_WIDTH_MM = 132

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const nz = (n: number) => (n === 0 ? 0 : n)

/** --ease-inout cubic-bezier(0.65, 0, 0.35, 1) approximated smoothly and deterministically */
function easeInOut(t: number): number {
    const x = clamp01(t)
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/** power3.out (no overshoot) */
function easeOut3(t: number): number {
    const x = clamp01(t)
    return 1 - Math.pow(1 - x, 3)
}

function segment(p: number, start: number, end: number): number {
    if (end <= start) return p >= end ? 1 : 0
    return clamp01((p - start) / (end - start))
}

export function getHeroPhase(p: number): HeroPhase {
    if (p < 0.15) return 'assembled'
    if (p < 0.45) return 'explode'
    if (p < 0.57) return 'reveal'
    if (p < 0.82) return 'reassemble'
    return 'settle'
}

/**
 * Pure deterministic function defining the entire 3D + SVG + UI hero rig at normalized progress p in [0, 1].
 * Offsets are returned in fractions of frame width W (multiply by FRAME_WIDTH_MM for scene units).
 */
export function pose(rawProgress: number, options: { mobile?: boolean } = {}): HeroRigPose {
    const p = clamp01(Number.isFinite(rawProgress) ? rawProgress : 0)
    const phase = getHeroPhase(p)
    const scale = options.mobile ? 0.65 : 1.0

    // Base hero pose (p = 0 and p = 1)
    const baseYaw = -30
    const basePitch = 10
    const baseDistance = options.mobile ? 295 : 258

    // Peak reveal camera (p = 0.51)
    const midRevealYaw = 78
    const midRevealPitch = 6
    const midRevealDistance = options.mobile ? 385 : 345

    // 1. Part separation curves (0 at p<=0.15 and p>=0.82)
    // Lenses lead forward (+0.30W)
    const lensOut = easeInOut(segment(p, 0.15, 0.41))
    const lensBack = easeInOut(segment(p, 0.63, 0.82))
    const lensSep = clamp01(lensOut - lensBack)

    // Temples follow (offset 0.03 in progress -> 0.18..0.44), return first (0.57..0.77)
    const templeOut = easeInOut(segment(p, 0.18, 0.44))
    const templeBack = easeInOut(segment(p, 0.57, 0.77))
    const templeSep = clamp01(templeOut - templeBack)

    // Hinges trail temples (0.21..0.45), return with temples (0.57..0.75)
    const hingeOut = easeInOut(segment(p, 0.21, 0.45))
    const hingeBack = easeInOut(segment(p, 0.57, 0.75))
    const hingeSep = clamp01(hingeOut - hingeBack)

    // Nose pads drift back & down (0.20..0.44), return (0.58..0.76)
    const padsOut = easeInOut(segment(p, 0.2, 0.44))
    const padsBack = easeInOut(segment(p, 0.58, 0.76))
    const padsSep = clamp01(padsOut - padsBack)

    // Slight breathing motion only during reveal hold (0.45..0.57), zero at both ends
    const breathe =
        p > 0.45 && p < 0.57 ? Math.sin(((p - 0.45) / 0.12) * Math.PI) * 0.008 * scale : 0

    // 2. Camera choreography
    let yawDeg: number
    let pitchDeg: number
    let distance: number

    if (p <= 0.15) {
        yawDeg = baseYaw
        pitchDeg = basePitch
        distance = baseDistance
    } else if (p <= 0.45) {
        const t = easeInOut(segment(p, 0.15, 0.45))
        yawDeg = lerp(baseYaw, 68, t)
        pitchDeg = lerp(basePitch, 6.8, t)
        distance = lerp(baseDistance, midRevealDistance, t)
    } else if (p <= 0.57) {
        const t = easeInOut(segment(p, 0.45, 0.57))
        yawDeg = lerp(68, midRevealYaw, Math.sin(t * Math.PI * 0.5))
        pitchDeg = lerp(6.8, midRevealPitch, Math.sin(t * Math.PI * 0.5))
        distance = midRevealDistance
    } else if (p <= 0.82) {
        const t = easeInOut(segment(p, 0.57, 0.82))
        yawDeg = lerp(midRevealYaw, -24, t)
        pitchDeg = lerp(midRevealPitch, 9.4, t)
        distance = lerp(midRevealDistance, baseDistance + 8, t)
    } else {
        const t = easeOut3(segment(p, 0.82, 1.0))
        yawDeg = lerp(-24, baseYaw, t)
        pitchDeg = lerp(9.4, basePitch, t)
        distance = lerp(baseDistance + 8, baseDistance, t)
    }

    // 3. Part offsets (in fractions of W)
    const frontOffset = { x: 0, y: 0, z: breathe * 0.5, rotY: 0 }

    const lensZ = (0.3 * lensSep + breathe) * scale
    const lensX = 0.032 * lensSep * scale

    const templeX = 0.18 * templeSep * scale
    const templeZ = (-0.45 * templeSep - breathe) * scale
    const templeRot = 0.07 * templeSep * scale

    const hingeX = 0.12 * hingeSep * scale
    const hingeZ = (-0.23 * hingeSep - breathe * 0.5) * scale

    const padsX = 0.038 * padsSep * scale
    const padsY = -0.08 * padsSep * scale
    const padsZ = -0.11 * padsSep * scale

    // 4. Floor contact shadow (widens and softens as parts separate)
    const maxSep = Math.max(lensSep, templeSep, hingeSep)
    const shadowScaleX = 1 + 0.46 * maxSep
    const shadowScaleZ = 1 + 0.65 * maxSep
    const shadowOpacity = lerp(0.28, 0.13, maxSep)
    const shadowBlur = 1 + 0.85 * maxSep

    // 5. UI choreography
    const headlineOut = easeOut3(segment(p, 0.15, 0.22))
    const headlineIn = easeOut3(segment(p, 0.84, 0.96))
    const headlineOpacity = p < 0.5 ? 1 - headlineOut : headlineIn
    const headlineY = p < 0.5 ? lerp(0, -24, headlineOut) : lerp(18, 0, headlineIn)

    let captionIndex: 0 | 1 | 2 | 3 = 0
    let captionOpacity = 0
    if (p >= 0.21 && p < 0.45) {
        captionIndex = 1
        captionOpacity = Math.min(easeOut3(segment(p, 0.21, 0.26)), 1 - segment(p, 0.42, 0.45))
    } else if (p >= 0.45 && p < 0.5) {
        captionIndex = 2
        captionOpacity = Math.min(easeOut3(segment(p, 0.45, 0.468)), 1 - segment(p, 0.488, 0.5))
    } else if (p >= 0.5 && p < 0.58) {
        captionIndex = 3
        captionOpacity = Math.min(easeOut3(segment(p, 0.5, 0.509)), 1 - segment(p, 0.555, 0.58))
    }

    const hotspotsOpacity =
        p >= 0.45 && p <= 0.57
            ? Math.min(easeOut3(segment(p, 0.45, 0.485)), 1 - easeOut3(segment(p, 0.54, 0.57)))
            : 0

    const collectionProgress = easeOut3(segment(p, 0.85, 1.0))

    return {
        progress: p,
        phase,
        camera: { yawDeg, pitchDeg, distance },
        parts: {
            front: { x: nz(frontOffset.x), y: nz(frontOffset.y), z: nz(frontOffset.z), rotY: nz(frontOffset.rotY) },
            lensL: { x: nz(-lensX), y: 0, z: nz(lensZ), rotY: 0 },
            lensR: { x: nz(lensX), y: 0, z: nz(lensZ), rotY: 0 },
            hingeL: { x: nz(-hingeX), y: 0, z: nz(hingeZ), rotY: 0 },
            hingeR: { x: nz(hingeX), y: 0, z: nz(hingeZ), rotY: 0 },
            templeL: { x: nz(-templeX), y: 0, z: nz(templeZ), rotY: nz(-templeRot) },
            templeR: { x: nz(templeX), y: 0, z: nz(templeZ), rotY: nz(templeRot) },
            padsL: { x: nz(-padsX), y: nz(padsY), z: nz(padsZ), rotY: 0 },
            padsR: { x: nz(padsX), y: nz(padsY), z: nz(padsZ), rotY: 0 },
        },
        shadow: {
            scaleX: shadowScaleX,
            scaleZ: shadowScaleZ,
            opacity: shadowOpacity,
            blur: shadowBlur,
        },
        ui: {
            headlineOpacity,
            headlineY,
            captionIndex,
            captionOpacity,
            hotspotsOpacity,
            collectionProgress,
        },
    }
}
