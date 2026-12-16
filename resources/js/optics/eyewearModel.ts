import {
    BufferGeometry,
    CatmullRomCurve3,
    Color,
    CylinderGeometry,
    DoubleSide,
    ExtrudeGeometry,
    Group,
    Material,
    Mesh,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    Path,
    Shape,
    TubeGeometry,
    Vector2,
    Vector3,
} from 'three'
import type { Shape as Silhouette } from '../types'

export interface EyewearRig {
    root: Group
    parts: {
        front: Group
        lensL: Group
        lensR: Group
        hingeL: Group
        hingeR: Group
        templeL: Group
        templeR: Group
        padsL: Group
        padsR: Group
    }
    restPositions: Record<keyof EyewearRig['parts'], Vector3>
    materials: {
        lens: MeshPhysicalMaterial
    }
    setCheapGlass: (cheap: boolean) => void
}

const INK_HEX = '#0B1B2B'
const BRASS_HEX = '#C8963E'

const faceCurveZ = (x: number, y: number) => -0.00115 * x * x - 0.00045 * y * y

/** Right-eye lens inner aperture points in mm (x in [11..56], centered around x=33.5) */
const APERTURES: Record<Silhouette, [number, number][]> = {
    square: [
        [12, 7.5],
        [15.5, 13.8],
        [33.5, 15.2],
        [51.5, 13.6],
        [54.2, 6.5],
        [52.6, -7.5],
        [47.5, -14.8],
        [33.5, -16.2],
        [18.5, -14.6],
        [13.4, -7.2],
    ],
    round: [
        [12.5, 5.5],
        [17.5, 14.2],
        [32.5, 17.6],
        [47.5, 14.5],
        [52.8, 5.2],
        [52.2, -5.8],
        [46.5, -15.4],
        [32.5, -18.2],
        [18.5, -15.2],
        [13, -5.5],
    ],
    'cat-eye': [
        [12.2, 6],
        [17, 12.2],
        [33.5, 13.5],
        [51.5, 16.2],
        [54.8, 10.2],
        [51, -4.5],
        [44.5, -12.6],
        [32.5, -14.8],
        [19.5, -12.8],
        [13.2, -5],
    ],
    aviator: [
        [12.2, 7.5],
        [16.5, 14.5],
        [34, 15.8],
        [52, 13.5],
        [55, 3.5],
        [51, -11.5],
        [42.5, -18.8],
        [29, -15.5],
        [18, -7],
        [13.2, 0.5],
    ],
}

function makeSplinePoints(pts: [number, number][], samples = 48): Vector2[] {
    const curve = new CatmullRomCurve3(
        pts.map(([x, y]) => new Vector3(x, y, 0)),
        true,
        'catmullrom',
        0.5,
    )
    return curve.getSpacedPoints(samples).slice(0, -1).map((v) => new Vector2(v.x, v.y))
}

function buildFrontShape(silhouette: Silhouette, templeY: number): { outer: Shape; holeR: Path; holeL: Path } {
    const isCat = silhouette === 'cat-eye'
    const isRound = silhouette === 'round'
    const isAviator = silhouette === 'aviator'
    const rimPad = isAviator ? 2.1 : 3.6
    const topBrow = isAviator ? 19.2 : isCat ? 21.5 : isRound ? 21.2 : 19.5
    const outerX = isCat ? 62.5 : 61.5
    const botY = isAviator ? -21.8 : isRound ? -22 : -19.8

    const outerPts: [number, number][] = [
        [0, 11.4],
        [8.5, 11.2],
        [14.5, topBrow - 1.2],
        [33.5, topBrow],
        [52.5, isCat ? topBrow + 2.2 : topBrow - 1.2],
        [outerX, templeY + 2.8],
        [outerX + 1.2, templeY - 2.6],
        [58.5, templeY - 4.2],
        [56.2, -8.2],
        [49.5, botY + 1.6],
        [33.5, botY],
        [16.5, botY + 1.8],
        [10.2, -5.5],
        [8.2, 4.8],
        [3.6, 7.6],
        [0, 7.9],
    ]

    // Build closed symmetric front silhouette from right half + mirrored left half
    const fullOuter: [number, number][] = [
        ...outerPts,
        ...outerPts
            .slice(1, -1)
            .reverse()
            .map(([x, y]): [number, number] => [-x, y]),
    ]

    const outerCurve = new CatmullRomCurve3(
        fullOuter.map(([x, y]) => new Vector3(x, y, 0)),
        true,
        'catmullrom',
        0.35,
    )
    const outerSamples = outerCurve.getSpacedPoints(128).slice(0, -1)
    const outer = new Shape(outerSamples.map((v) => new Vector2(v.x, v.y)))

    const rightAperture = makeSplinePoints(APERTURES[silhouette], 48)
    const leftAperture = rightAperture
        .slice()
        .reverse()
        .map((v) => new Vector2(-v.x, v.y))

    // Slightly expand/contract for rimPad feel via smooth contour
    const holeR = new Path(rightAperture.slice().reverse())
    const holeL = new Path(leftAperture.slice().reverse())
    void rimPad

    return { outer, holeR, holeL }
}

function bendGeometryToFace(geo: BufferGeometry, offsetX = 0, offsetZ = 0) {
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + offsetX
        const wy = pos.getY(i)
        const wz = pos.getZ(i)
        pos.setZ(i, wz + faceCurveZ(wx, wy) - offsetZ)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
}

function buildTempleGeometry(side: -1 | 1, isMetal: boolean): BufferGeometry {
    // Local origin (0, 0, 0) sits right at the hinge pin!
    // Drawn in XY as side profile (X = forward/back along -Z once rotated, Y = vertical), then rotated into Z-back
    const h = isMetal ? 1.5 : 3.2
    const profile = new Shape()
    profile.moveTo(0, h)
    profile.bezierCurveTo(22, h * 0.92, 56, h * 0.65, 88, h * 0.45)
    profile.bezierCurveTo(104, h * 0.35, 114, -4.5, 123, -19.5)
    profile.quadraticCurveTo(125.5, -24.5, 121.5, -26.2)
    profile.quadraticCurveTo(117, -27.2, 114, -22)
    profile.bezierCurveTo(105, -8.5, 95, -h * 0.55, 82, -h * 0.58)
    profile.bezierCurveTo(52, -h * 0.65, 22, -h * 0.85, 0, -h)
    profile.closePath()

    const thickness = isMetal ? 1.4 : 2.3
    const geo = new ExtrudeGeometry(profile, {
        depth: thickness,
        bevelEnabled: true,
        bevelThickness: isMetal ? 0.32 : 0.65,
        bevelSize: isMetal ? 0.28 : 0.55,
        bevelSegments: 3,
        curveSegments: 24,
    })

    // Map side profile (+X -> -Z, +Z -> X thickness) so local origin is at hinge pin
    geo.translate(0, 0, -thickness / 2)
    geo.rotateY(Math.PI / 2)

    // Subtle anatomical temple bow (slight outward clearance then inward wrap at ear tip)
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i) // 0 at hinge, -125 at tip
        const t = Math.min(1, Math.max(0, -z / 125))
        const bow = Math.sin(t * Math.PI) * 2.4 - Math.pow(t, 2.2) * 9.5
        pos.setX(i, pos.getX(i) + side * bow)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    return geo
}

function buildHingeGroup(side: -1 | 1, brass: Material): Group {
    const group = new Group()
    group.name = side < 0 ? 'hingeL' : 'hingeR'

    // Mounting plate anchored toward front endpiece
    const plate = new Shape()
    plate.moveTo(-2.2, -3.2)
    plate.lineTo(2.2, -3.2)
    plate.lineTo(2.2, 3.2)
    plate.lineTo(-2.2, 3.2)
    plate.closePath()

    const plateGeo = new ExtrudeGeometry(plate, {
        depth: 1.1,
        bevelEnabled: true,
        bevelThickness: 0.22,
        bevelSize: 0.22,
        bevelSegments: 2,
    })
    plateGeo.translate(0, 0, -0.55)
    const plateMesh = new Mesh(plateGeo, brass)
    plateMesh.position.set(-side * 1.1, 0, 1.4)
    group.add(plateMesh)

    // Five-barrel interlocking hinge cylinder centered at (0, 0, 0)
    for (let b = -2; b <= 2; b++) {
        const barrel = new Mesh(new CylinderGeometry(1.55, 1.55, 1.12, 20), brass)
        barrel.position.set(0, b * 1.24, 0)
        group.add(barrel)
    }
    // Center screw cap
    const cap = new Mesh(new CylinderGeometry(0.85, 0.85, 6.8, 16), brass)
    group.add(cap)

    return group
}

function buildPadsGroup(side: -1 | 1, brass: Material, silicone: Material): Group {
    const group = new Group()
    group.name = side < 0 ? 'padsL' : 'padsR'

    // Gooseneck brass pad arm starting at (0, 0, 0)
    const armCurve = new CatmullRomCurve3([
        new Vector3(0, 0, 0),
        new Vector3(-side * 1.1, -1.6, -1.8),
        new Vector3(-side * 0.6, -3.9, -3.8),
        new Vector3(side * 0.5, -4.8, -4.4),
    ])
    const armMesh = new Mesh(new TubeGeometry(armCurve, 18, 0.45, 10, false), brass)
    group.add(armMesh)

    // Beveled teardrop clear pad
    const padShape = new Shape()
    padShape.moveTo(0, 3.6)
    padShape.bezierCurveTo(2.3, 3.6, 2.8, 0.6, 2.2, -2.5)
    padShape.bezierCurveTo(1.6, -4.5, -1.6, -4.5, -2.2, -2.5)
    padShape.bezierCurveTo(-2.8, 0.6, -2.3, 3.6, 0, 3.6)
    const padGeo = new ExtrudeGeometry(padShape, {
        depth: 1.2,
        bevelEnabled: true,
        bevelThickness: 0.48,
        bevelSize: 0.35,
        bevelSegments: 3,
    })
    padGeo.translate(0, 0, -0.6)
    const padMesh = new Mesh(padGeo, silicone)
    padMesh.position.set(side * 0.7, -4.9, -4.5)
    padMesh.rotation.set(0.18, side * 0.42, -side * 0.14)
    group.add(padMesh)

    return group
}

export function createEyewearModel(options: {
    silhouette: Silhouette
    color: string
    sun: boolean
    heroMode?: boolean
}): EyewearRig {
    const { silhouette, color, sun, heroMode = false } = options
    const isMetal = silhouette === 'aviator'
    const templeY = silhouette === 'cat-eye' ? 14.5 : silhouette === 'round' ? 10.5 : 11.8

    // Hero always uses Deep Ink Navy #0B1B2B acetate + Lens Brass #C8963E hardware
    const frameColor = heroMode ? INK_HEX : color

    const acetate = new MeshPhysicalMaterial({
        color: new Color(frameColor),
        roughness: 0.22,
        metalness: 0.04,
        clearcoat: 0.94,
        clearcoatRoughness: 0.1,
        ior: 1.49,
        reflectivity: 0.85,
        envMapIntensity: 1.35,
    })

    const brass = new MeshStandardMaterial({
        color: new Color(BRASS_HEX),
        metalness: 0.88,
        roughness: 0.22,
        envMapIntensity: 1.3,
    })

    const silicone = new MeshPhysicalMaterial({
        color: new Color('#F7F3EC'),
        roughness: 0.25,
        metalness: 0,
        transmission: 0.65,
        opacity: 0.78,
        transparent: true,
        ior: 1.42,
    })

    const lensMaterial = new MeshPhysicalMaterial({
        color: new Color(sun ? '#142230' : '#F4F8FC'),
        roughness: sun ? 0.08 : 0.02,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        ior: 1.52,
        reflectivity: 1.0,
        envMapIntensity: 2.1,
        transmission: 0,
        opacity: sun ? 0.78 : 0.16,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
    })

    const lensEdgeMaterial = new MeshStandardMaterial({
        color: new Color(INK_HEX),
        roughness: 0.18,
        metalness: 0.08,
        transparent: true,
        opacity: sun ? 0.55 : 0.26,
    })

    const root = new Group()
    root.name = 'eyewearRoot'

    // 1. FRONT
    const front = new Group()
    front.name = 'front'
    const { outer, holeR, holeL } = buildFrontShape(silhouette, templeY)
    outer.holes.push(holeR, holeL)
    const frontDepth = isMetal ? 1.8 : 3.2
    const frontGeo = new ExtrudeGeometry(outer, {
        depth: frontDepth,
        bevelEnabled: true,
        bevelThickness: isMetal ? 0.45 : 0.9,
        bevelSize: isMetal ? 0.35 : 0.75,
        bevelSegments: 4,
        curveSegments: 28,
    })
    frontGeo.translate(0, 0, -frontDepth / 2)
    bendGeometryToFace(frontGeo)
    const frontMesh = new Mesh(frontGeo, isMetal ? brass : acetate)
    front.add(frontMesh)

    // Aviator top double bar
    if (isMetal) {
        const barCurve = new CatmullRomCurve3([
            new Vector3(-16, 18.2, faceCurveZ(-16, 18.2)),
            new Vector3(0, 18.8, faceCurveZ(0, 18.8) + 0.6),
            new Vector3(16, 18.2, faceCurveZ(16, 18.2)),
        ])
        front.add(new Mesh(new TubeGeometry(barCurve, 20, 0.85, 12, false), brass))
    }

    // Endpiece lugs & flush Lens Brass front rivets
    for (const side of [-1, 1] as const) {
        const lugCurve = new CatmullRomCurve3([
            new Vector3(side * 58.5, templeY, faceCurveZ(side * 58.5, templeY)),
            new Vector3(side * 62.6, templeY, faceCurveZ(side * 62.6, templeY) - 2.6),
            new Vector3(side * 63.0, templeY, -7.2),
        ])
        front.add(new Mesh(new TubeGeometry(lugCurve, 12, isMetal ? 1.4 : 2.35, 12, false), isMetal ? brass : acetate))

        // Dual brass front pins on each endpiece
        for (const dy of [-1.25, 1.25]) {
            const pin = new Mesh(new CylinderGeometry(0.62, 0.62, 1.1, 14), brass)
            pin.rotation.x = Math.PI / 2
            pin.position.set(side * 58.8, templeY + dy, faceCurveZ(side * 58.8, templeY) + frontDepth * 0.48)
            front.add(pin)
        }
    }
    root.add(front)

    // 2. LENSES (centered at each lens's local pivot)
    const rightAp = makeSplinePoints(APERTURES[silhouette], 48)
    const buildLens = (side: -1 | 1): Group => {
        const cx = side * 33.0
        const cy = 0
        const cz = faceCurveZ(cx, cy) + 0.25
        const group = new Group()
        group.name = side < 0 ? 'lensL' : 'lensR'
        group.position.set(cx, cy, cz)

        const localPts = (side < 0 ? rightAp.slice().reverse().map((v) => new Vector2(-v.x, v.y)) : rightAp).map(
            (v) => new Vector2(v.x - cx, v.y - cy),
        )
        const lensShape = new Shape(localPts)
        const lensGeo = new ExtrudeGeometry(lensShape, {
            depth: 1.4,
            bevelEnabled: true,
            bevelThickness: 0.26,
            bevelSize: 0.16,
            bevelSegments: 2,
            curveSegments: 28,
        })
        lensGeo.translate(0, 0, -0.7)
        bendGeometryToFace(lensGeo, cx, cz)

        // Subtle meniscus dome
        const pos = lensGeo.getAttribute('position')
        for (let i = 0; i < pos.count; i++) {
            const lx = pos.getX(i)
            const ly = pos.getY(i)
            const r2 = Math.min(1, (lx * lx) / 480 + (ly * ly) / 300)
            pos.setZ(i, pos.getZ(i) + 1.15 * (1 - r2))
        }
        pos.needsUpdate = true
        lensGeo.computeVertexNormals()

        const lensMesh = new Mesh(lensGeo, lensMaterial)
        group.add(lensMesh)

        // Faint ink-tinted beveled outer edge ring
        const edgeCurve = new CatmullRomCurve3(
            localPts.map((v) => new Vector3(v.x, v.y, faceCurveZ(v.x + cx, v.y) - cz)),
            true,
        )
        const edgeMesh = new Mesh(new TubeGeometry(edgeCurve, 56, 0.34, 8, true), lensEdgeMaterial)
        group.add(edgeMesh)

        return group
    }

    const lensL = buildLens(-1)
    const lensR = buildLens(1)
    root.add(lensL, lensR)

    // 3. HINGES (centered at each hinge's local pivot)
    const hingeL = buildHingeGroup(-1, brass)
    hingeL.position.set(-63.0, templeY, -8.2)
    const hingeR = buildHingeGroup(1, brass)
    hingeR.position.set(63.0, templeY, -8.2)
    root.add(hingeL, hingeR)

    // 4. TEMPLES (origin at hinge pin pivot)
    const buildTemple = (side: -1 | 1): Group => {
        const group = new Group()
        group.name = side < 0 ? 'templeL' : 'templeR'
        group.position.set(side * 63.4, templeY, -9.0)

        const armMesh = new Mesh(buildTempleGeometry(side, isMetal), isMetal ? brass : acetate)
        group.add(armMesh)

        // Brass hinge lug + dual brass temple pins
        for (const dz of [-7.5, -12.5]) {
            const rivet = new Mesh(new CylinderGeometry(0.55, 0.55, 3.6, 12), brass)
            rivet.rotation.z = Math.PI / 2
            rivet.position.set(side * 0.45, 0, dz)
            group.add(rivet)
        }

        return group
    }

    const templeL = buildTemple(-1)
    const templeR = buildTemple(1)
    root.add(templeL, templeR)

    // 5. NOSE PADS (brass pad arm + clear pad, centered at bridge mount)
    const padsL = buildPadsGroup(-1, brass, silicone)
    padsL.position.set(-9.6, 1.5, -2.2)
    const padsR = buildPadsGroup(1, brass, silicone)
    padsR.position.set(9.6, 1.5, -2.2)
    root.add(padsL, padsR)

    const parts = {
        front,
        lensL,
        lensR,
        hingeL,
        hingeR,
        templeL,
        templeR,
        padsL,
        padsR,
    }

    const restPositions = {
        front: front.position.clone(),
        lensL: lensL.position.clone(),
        lensR: lensR.position.clone(),
        hingeL: hingeL.position.clone(),
        hingeR: hingeR.position.clone(),
        templeL: templeL.position.clone(),
        templeR: templeR.position.clone(),
        padsL: padsL.position.clone(),
        padsR: padsR.position.clone(),
    }

    const setCheapGlass = (cheap: boolean) => {
        lensMaterial.envMapIntensity = cheap ? 1.1 : 2.1
        lensMaterial.clearcoat = cheap ? 0.4 : 1.0
        lensMaterial.needsUpdate = true
    }

    return { root, parts, restPositions, materials: { lens: lensMaterial }, setCheapGlass }
}
