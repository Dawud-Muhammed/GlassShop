import {
    ACESFilmicToneMapping,
    BufferGeometry,
    CanvasTexture,
    Color,
    DirectionalLight,
    Group,
    HemisphereLight,
    Material,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    PerspectiveCamera,
    PlaneGeometry,
    PMREMGenerator,
    Scene,
    Texture,
    Vector3,
    WebGLRenderer,
} from 'three'
import type { Shape as Silhouette } from '../types'
import { createEyewearModel, type EyewearRig } from './eyewearModel'
import { FRAME_WIDTH_MM, type HeroRigPose, pose } from './heroPose'

export type StudioMode = 'hero' | 'viewer' | 'tracker'

export interface HotspotCoord {
    id: 'front' | 'lens' | 'hinge' | 'temple' | 'pads'
    xPct: number
    yPct: number
}

export interface StudioOptions {
    shape: Silhouette
    color: string
    sun: boolean
    mode: StudioMode
    mobile: boolean
    onRendered: () => void
    onError: () => void
    onMetrics?: (metrics: { fps: number; dpr: number }) => void
    onHotspots?: (coords: HotspotCoord[], pose: HeroRigPose) => void
}

function disposeObjectTree(root: Group | Scene) {
    const geometries = new Set<BufferGeometry>()
    const materials = new Set<Material>()
    const textures = new Set<Texture>()
    root.traverse((obj) => {
        if (!(obj instanceof Mesh)) return
        geometries.add(obj.geometry)
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const mat of mats) {
            materials.add(mat)
            for (const value of Object.values(mat)) {
                if (value instanceof Texture) textures.add(value)
            }
        }
    })
    geometries.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    textures.forEach((t) => t.dispose())
}

function createStudioEnvironment(renderer: WebGLRenderer) {
    const room = new Scene()
    room.background = new Color(0.16, 0.19, 0.23)

    const panel = (x: number, y: number, z: number, w: number, h: number, color: Color, roll = 0) => {
        const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color }))
        mesh.position.set(x, y, z)
        mesh.lookAt(0, 0, 0)
        mesh.rotateZ(roll)
        room.add(mesh)
    }

    // Overhead ivory softbox + side rim panels to reveal dark acetate bevels & brass hardware
    panel(-4.5, 7.5, 4.5, 13, 3.8, new Color(5.8, 5.6, 5.3), -0.1)
    panel(-8.0, 1.5, 2.0, 1.8, 8.8, new Color(3.6, 3.8, 4.2))
    panel(7.5, 2.5, -2.5, 2.8, 11, new Color(5.2, 4.7, 4.1), 0.22)
    panel(0.0, 5.0, -8.5, 18, 2.8, new Color(4.4, 4.7, 5.2))
    panel(0.0, -7.0, 1.0, 14, 9.0, new Color(0.92, 0.89, 0.84))
    panel(1.5, 3.8, 8.5, 11, 0.9, new Color(3.0, 3.2, 3.5), 0.35)

    const generator = new PMREMGenerator(renderer)
    try {
        return generator.fromScene(room, 0, 0.1, 32, { size: 128 })
    } finally {
        generator.dispose()
        disposeObjectTree(room)
    }
}

function createShadowTexture(): CanvasTexture {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')!
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(11, 27, 43, 0.85)')
    grad.addColorStop(0.38, 'rgba(11, 27, 43, 0.42)')
    grad.addColorStop(0.72, 'rgba(11, 27, 43, 0.1)')
    grad.addColorStop(1, 'rgba(11, 27, 43, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    const tex = new CanvasTexture(canvas)
    tex.needsUpdate = true
    return tex
}

export function createStudio(canvas: HTMLCanvasElement, initial: StudioOptions) {
    let renderer: WebGLRenderer
    try {
        renderer = new WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true,
            powerPreference: 'high-performance',
        })
    } catch {
        initial.onError()
        return null
    }

    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08

    const scene = new Scene()
    const camera = new PerspectiveCamera(initial.mobile ? 36 : 31, 1, 1, 1400)
    const environment = createStudioEnvironment(renderer)
    scene.environment = environment.texture
    scene.environmentIntensity = 0.88

    // Soft studio key + gentle rim so Deep Ink Navy acetate never collapses to black
    const keyLight = new DirectionalLight(0xfff6e9, 1.85)
    keyLight.position.set(-45, 72, 95)

    const rimLight = new DirectionalLight(0xeaf2ff, 1.55)
    rimLight.position.set(85, 55, -120)

    const fillHemi = new HemisphereLight(0xf7f3ec, 0xcac3b8, 0.72)
    scene.add(keyLight, rimLight, fillHemi)

    // Contact shadow plane on floor
    const shadowTexture = createShadowTexture()
    const shadowMaterial = new MeshBasicMaterial({
        map: shadowTexture,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
    })
    const shadowPlane = new Mesh(new PlaneGeometry(210, 170), shadowMaterial)
    shadowPlane.rotation.x = -Math.PI / 2
    shadowPlane.position.set(0, -34, -45)
    scene.add(shadowPlane)

    let opts = initial
    let eyewear: EyewearRig = createEyewearModel({
        silhouette: opts.shape,
        color: opts.color,
        sun: opts.sun,
        heroMode: opts.mode === 'hero',
    })
    scene.add(eyewear.root)

    let width = 0
    let height = 0
    let visible = true
    let disposed = false
    let renderedFirst = false
    let rafId = 0

    // Interactive orbit (viewer mode) & parallax (hero mode)
    let viewerYaw = -22
    let viewerPitch = 8
    let parallaxX = 0
    let parallaxY = 0
    let currentPose: HeroRigPose = pose(0, { mobile: opts.mobile })

    // Frame-time DPR scaler
    let dprCap = opts.mobile ? 1.5 : 2.0
    let currentDpr = Math.min(window.devicePixelRatio || 1, dprCap)
    let slowFrameCount = 0
    let lastFrameTs = 0
    let fpsSmoothed = 60

    const lookTarget = new Vector3(0, -1, -28)
    const projVec = new Vector3()

    function applyHeroPose(p: HeroRigPose) {
        const { parts, restPositions } = eyewear
        const W = FRAME_WIDTH_MM

        parts.front.position.set(
            restPositions.front.x + p.parts.front.x * W,
            restPositions.front.y + p.parts.front.y * W,
            restPositions.front.z + p.parts.front.z * W,
        )
        parts.lensL.position.set(
            restPositions.lensL.x + p.parts.lensL.x * W,
            restPositions.lensL.y + p.parts.lensL.y * W,
            restPositions.lensL.z + p.parts.lensL.z * W,
        )
        parts.lensR.position.set(
            restPositions.lensR.x + p.parts.lensR.x * W,
            restPositions.lensR.y + p.parts.lensR.y * W,
            restPositions.lensR.z + p.parts.lensR.z * W,
        )
        parts.hingeL.position.set(
            restPositions.hingeL.x + p.parts.hingeL.x * W,
            restPositions.hingeL.y + p.parts.hingeL.y * W,
            restPositions.hingeL.z + p.parts.hingeL.z * W,
        )
        parts.hingeR.position.set(
            restPositions.hingeR.x + p.parts.hingeR.x * W,
            restPositions.hingeR.y + p.parts.hingeR.y * W,
            restPositions.hingeR.z + p.parts.hingeR.z * W,
        )
        parts.templeL.position.set(
            restPositions.templeL.x + p.parts.templeL.x * W,
            restPositions.templeL.y + p.parts.templeL.y * W,
            restPositions.templeL.z + p.parts.templeL.z * W,
        )
        parts.templeL.rotation.y = p.parts.templeL.rotY
        parts.templeR.position.set(
            restPositions.templeR.x + p.parts.templeR.x * W,
            restPositions.templeR.y + p.parts.templeR.y * W,
            restPositions.templeR.z + p.parts.templeR.z * W,
        )
        parts.templeR.rotation.y = p.parts.templeR.rotY

        parts.padsL.position.set(
            restPositions.padsL.x + p.parts.padsL.x * W,
            restPositions.padsL.y + p.parts.padsL.y * W,
            restPositions.padsL.z + p.parts.padsL.z * W,
        )
        parts.padsR.position.set(
            restPositions.padsR.x + p.parts.padsR.x * W,
            restPositions.padsR.y + p.parts.padsR.y * W,
            restPositions.padsR.z + p.parts.padsR.z * W,
        )

        shadowPlane.scale.set(p.shadow.scaleX, p.shadow.scaleZ, 1)
        shadowMaterial.opacity = p.shadow.opacity

        // Camera spherical orbit around optical centroid
        const parallaxGain = p.progress <= 0.15 || p.progress >= 0.96 ? 1 : 0
        const yaw = MathUtils.degToRad(p.camera.yawDeg + parallaxX * 2.0 * parallaxGain)
        const pitch = MathUtils.degToRad(p.camera.pitchDeg + parallaxY * 1.4 * parallaxGain)
        const r = p.camera.distance

        camera.fov = opts.mobile ? 38 : 31
        camera.aspect = width / height
        camera.position.set(
            lookTarget.x + r * Math.cos(pitch) * Math.sin(yaw),
            lookTarget.y + r * Math.sin(pitch),
            lookTarget.z + r * Math.cos(pitch) * Math.cos(yaw),
        )
        camera.lookAt(lookTarget)

        // Slight editorial right-bleed offset on desktop hero only
        if (opts.mode === 'hero' && !opts.mobile) {
            camera.setViewOffset(width, height, width * 0.045, 0, width, height)
        } else {
            camera.clearViewOffset()
        }
        camera.updateProjectionMatrix()
    }

    function applyViewerPose() {
        const yaw = MathUtils.degToRad(viewerYaw)
        const pitch = MathUtils.degToRad(viewerPitch)
        const r = 345
        camera.fov = opts.mobile ? 36 : 30
        camera.aspect = width / height
        camera.clearViewOffset()
        camera.position.set(
            lookTarget.x + r * Math.cos(pitch) * Math.sin(yaw),
            lookTarget.y + r * Math.sin(pitch),
            lookTarget.z + r * Math.cos(pitch) * Math.cos(yaw),
        )
        camera.lookAt(lookTarget)
        camera.updateProjectionMatrix()
    }

    function emitHotspots() {
        if (!opts.onHotspots || !width || !height) return
        eyewear.root.updateMatrixWorld(true)
        camera.updateMatrixWorld(true)

        const projectPart = (id: HotspotCoord['id'], obj: Group, offset: [number, number, number]): HotspotCoord => {
            projVec.set(...offset).applyMatrix4(obj.matrixWorld).project(camera)
            return {
                id,
                xPct: MathUtils.clamp((projVec.x * 0.5 + 0.5) * 100, 6, 94),
                yPct: MathUtils.clamp((-projVec.y * 0.5 + 0.5) * 100, 8, 92),
            }
        }

        const coords: HotspotCoord[] = [
            projectPart('front', eyewear.parts.front, [0, 18, 0]),
            projectPart('lens', eyewear.parts.lensR, [0, -8, 2]),
            projectPart('hinge', eyewear.parts.hingeR, [0, 0, 0]),
            projectPart('temple', eyewear.parts.templeR, [0, -6, -24]),
            projectPart('pads', eyewear.parts.padsR, [0, -8, -2]),
        ]
        opts.onHotspots(coords, currentPose)
    }

    function draw(now: number) {
        rafId = 0
        if (disposed || !visible || !width || !height) return
        if (renderer.getContext().isContextLost()) {
            opts.onError()
            return
        }

        const t0 = performance.now()
        if (opts.mode === 'hero' || opts.mode === 'tracker') {
            applyHeroPose(currentPose)
        } else {
            applyViewerPose()
        }

        try {
            renderer.render(scene, camera)
        } catch {
            opts.onError()
            return
        }

        const renderMs = performance.now() - t0
        if (lastFrameTs > 0) {
            const dt = Math.max(1, now - lastFrameTs)
            if (dt < 250) {
                fpsSmoothed = fpsSmoothed * 0.82 + (1000 / dt) * 0.18
            }
        }
        lastFrameTs = now

        // Frame-time sampler: drop DPR or glass transmission if frame budget exceeds 20ms
        if (renderMs > 20) {
            slowFrameCount++
            if (slowFrameCount >= 4) {
                if (currentDpr > 1.0) {
                    currentDpr = Math.max(1.0, Number((currentDpr - 0.25).toFixed(2)))
                    renderer.setDrawingBufferSize(width, height, currentDpr)
                } else if (opts.mobile) {
                    eyewear.setCheapGlass(true)
                }
                slowFrameCount = 0
            }
        } else {
            slowFrameCount = Math.max(0, slowFrameCount - 1)
        }

        opts.onMetrics?.({ fps: Math.round(fpsSmoothed), dpr: currentDpr })
        if (opts.mode === 'hero') emitHotspots()

        if (!renderedFirst) {
            renderedFirst = true
            opts.onRendered()
        }
    }

    function requestRender() {
        if (!rafId && !disposed && visible) {
            rafId = requestAnimationFrame(draw)
        }
    }

    function resize() {
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        if (!w || !h) return
        width = w
        height = h
        dprCap = opts.mobile ? 1.5 : 2.0
        currentDpr = Math.min(window.devicePixelRatio || 1, dprCap)
        renderer.setDrawingBufferSize(w, h, currentDpr)
        requestRender()
    }

    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)

    const intersectionObserver = new IntersectionObserver(
        (entries) => {
            visible = entries.some((e) => e.isIntersecting)
            if (visible) requestRender()
        },
        { threshold: 0.01 },
    )
    intersectionObserver.observe(canvas)

    // Viewer pointer & keyboard handlers
    let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | undefined

    function onPointerDown(e: PointerEvent) {
        if (opts.mode !== 'viewer' || !e.isPrimary || e.button !== 0) return
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: viewerYaw, pitch: viewerPitch }
        canvas.setPointerCapture(e.pointerId)
        canvas.style.cursor = 'grabbing'
    }

    function onPointerMove(e: PointerEvent) {
        if (opts.mode === 'viewer' && drag?.id === e.pointerId) {
            viewerYaw = drag.yaw + ((e.clientX - drag.x) * 240) / Math.max(1, width)
            viewerPitch = MathUtils.clamp(drag.pitch + ((e.clientY - drag.y) * 80) / Math.max(1, height), -38, 34)
            requestRender()
        }
    }

    function onPointerUp() {
        if (opts.mode === 'viewer') {
            drag = undefined
            canvas.style.cursor = 'grab'
        }
    }

    function onKeyDown(e: KeyboardEvent) {
        if (opts.mode !== 'viewer') return
        switch (e.key) {
            case 'ArrowLeft':
                viewerYaw -= 15
                break
            case 'ArrowRight':
                viewerYaw += 15
                break
            case 'ArrowUp':
                viewerPitch = Math.max(-38, viewerPitch - 8)
                break
            case 'ArrowDown':
                viewerPitch = Math.min(34, viewerPitch + 8)
                break
            case 'Home':
                viewerYaw = -22
                viewerPitch = 8
                break
            default:
                return
        }
        e.preventDefault()
        requestRender()
    }

    function onContextLost(e: Event) {
        e.preventDefault()
        opts.onError()
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('lostpointercapture', onPointerUp)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('keydown', onKeyDown)
    canvas.addEventListener('webglcontextlost', onContextLost)

    resize()

    return {
        setPose(nextPose: HeroRigPose) {
            currentPose = nextPose
            requestRender()
        },
        setParallax(nx: number, ny: number) {
            parallaxX = MathUtils.clamp(nx, -1, 1)
            parallaxY = MathUtils.clamp(ny, -1, 1)
            requestRender()
        },
        updateConfig(next: Partial<StudioOptions>) {
            const rebuild =
                (next.shape && next.shape !== opts.shape) ||
                (next.color && next.color !== opts.color) ||
                (next.sun !== undefined && next.sun !== opts.sun)
            opts = { ...opts, ...next }
            if (rebuild) {
                scene.remove(eyewear.root)
                disposeObjectTree(eyewear.root)
                eyewear = createEyewearModel({
                    silhouette: opts.shape,
                    color: opts.color,
                    sun: opts.sun,
                    heroMode: opts.mode === 'hero',
                })
                scene.add(eyewear.root)
            }
            resize()
            requestRender()
        },
        resetView() {
            viewerYaw = -22
            viewerPitch = 8
            requestRender()
        },
        dispose() {
            disposed = true
            cancelAnimationFrame(rafId)
            resizeObserver.disconnect()
            intersectionObserver.disconnect()
            canvas.removeEventListener('pointerdown', onPointerDown)
            canvas.removeEventListener('pointermove', onPointerMove)
            canvas.removeEventListener('lostpointercapture', onPointerUp)
            canvas.removeEventListener('pointerup', onPointerUp)
            canvas.removeEventListener('keydown', onKeyDown)
            canvas.removeEventListener('webglcontextlost', onContextLost)
            disposeObjectTree(scene)
            shadowTexture.dispose()
            environment.dispose()
            renderer.dispose()
        },
    }
}
