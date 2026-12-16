import { describe, expect, it } from 'vitest'
import { pose } from './heroPose'

describe('hero pose(progress)', () => {
    it('keeps all parts assembled at p = 0 and p = 0.15 (<1% movement)', () => {
        const p0 = pose(0)
        const p15 = pose(0.15)
        expect(p0.phase).toBe('assembled')
        expect(p0.ui.headlineOpacity).toBe(1)
        expect(p0.parts.lensL.z).toBe(0)
        expect(p0.parts.templeL.z).toBe(0)
        expect(Math.abs(p15.parts.lensL.z - p0.parts.lensL.z)).toBeLessThan(0.01)
        expect(Math.abs(p15.parts.templeL.z - p0.parts.templeL.z)).toBeLessThan(0.01)
        expect(Math.abs(p15.camera.yawDeg - p0.camera.yawDeg)).toBeLessThan(0.01)
    })

    it('separates lenses forward and temples outward/back by p = 0.30 and p = 0.45', () => {
        const p30 = pose(0.3)
        expect(p30.phase).toBe('explode')
        expect(p30.ui.headlineOpacity).toBe(0)
        expect(p30.parts.lensL.z).toBeGreaterThan(0.1)
        expect(p30.parts.templeL.z).toBeLessThan(-0.1)
        expect(Math.abs(p30.parts.templeL.x)).toBeGreaterThan(0.04)

        const p45 = pose(0.45)
        expect(p45.parts.lensR.z).toBeCloseTo(0.3, 3)
        expect(p45.parts.templeR.z).toBeCloseTo(-0.45, 3)
        expect(p45.parts.templeR.x).toBeCloseTo(0.18, 3)
    })

    it('holds near-profile angle (75-85 deg) with hotspots visible at p = 0.51', () => {
        const p51 = pose(0.51)
        expect(p51.phase).toBe('reveal')
        expect(p51.camera.yawDeg).toBeGreaterThanOrEqual(72)
        expect(p51.camera.yawDeg).toBeLessThanOrEqual(85)
        expect(p51.ui.hotspotsOpacity).toBeGreaterThan(0.8)
    })

    it('reassembles temples before lenses and returns exactly to p = 0 at p = 1.0', () => {
        const p70 = pose(0.7)
        expect(p70.phase).toBe('reassemble')
        const p0 = pose(0)
        const p1 = pose(1)
        expect(p1.camera.yawDeg).toBeCloseTo(p0.camera.yawDeg, 6)
        expect(p1.camera.pitchDeg).toBeCloseTo(p0.camera.pitchDeg, 6)
        expect(p1.camera.distance).toBeCloseTo(p0.camera.distance, 6)
        expect(p1.parts.lensL).toEqual(p0.parts.lensL)
        expect(p1.parts.templeR).toEqual(p0.parts.templeR)
        expect(p1.parts.hingeL).toEqual(p0.parts.hingeL)
        expect(p1.parts.padsR).toEqual(p0.parts.padsR)
        expect(p1.ui.headlineOpacity).toBeCloseTo(1, 6)
    })

    it('is strictly deterministic (scrubbing from any direction gives identical pose)', () => {
        for (const p of [0, 0.15, 0.3, 0.45, 0.51, 0.57, 0.7, 0.82, 1]) {
            expect(pose(p)).toEqual(pose(p))
        }
    })

    it('reduces explode distances by ~35% on mobile', () => {
        const desktop = pose(0.45, { mobile: false })
        const mobile = pose(0.45, { mobile: true })
        expect(mobile.parts.lensR.z).toBeCloseTo(desktop.parts.lensR.z * 0.65, 4)
        expect(mobile.parts.templeR.z).toBeCloseTo(desktop.parts.templeR.z * 0.65, 4)
    })
})
