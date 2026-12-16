import {
    Box3,
    DirectionalLight,
    HemisphereLight,
    LoadingManager,
    Mesh,
    PerspectiveCamera,
    Scene,
    Texture,
    Vector3,
    WebGLRenderer,
    SRGBColorSpace,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

/** Render self-contained glTF assets on demand, including keyboard and resize events. */
export async function showModel(canvas: HTMLCanvasElement, url: string, signal: AbortSignal) {
    if (!window.WebGL2RenderingContext || !canvas.getContext('webgl2', { alpha: true, antialias: true }))
        throw new Error('WebGL unavailable')
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error('Model unavailable')
    const manager = new LoadingManager()
    manager.setURLModifier((source) => {
        if (!source.startsWith('data:') && !source.startsWith('blob:'))
            throw new Error('Unembedded model asset')
        return source
    })
    const gltf = await new GLTFLoader(manager).parseAsync(await response.arrayBuffer(), '')
    const bounds = new Box3().setFromObject(gltf.scene)
    const radius = bounds.getSize(new Vector3()).length() / 2
    if (!radius || !Number.isFinite(radius)) throw new Error('Invalid model size')
    const scene = new Scene()
    const camera = new PerspectiveCamera(36, 1, 0.01, 150)
    const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
    renderer.outputColorSpace = SRGBColorSpace
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    gltf.scene.position.sub(bounds.getCenter(new Vector3()))
    const key = new DirectionalLight(0xfff9ed, 3)
    key.position.set(2, 3, 5)
    const fill = new DirectionalLight(0xdceaff, 2)
    fill.position.set(-2, 1, -4)
    scene.add(gltf.scene)
    scene.scale.setScalar(1 / radius)
    scene.add(key, fill, new HemisphereLight(0xffffff, 0xa0b0d5, 2))
    camera.position.set(0, 0, 4)
    const controls = new OrbitControls(camera, canvas)
    controls.enablePan = false
    controls.minDistance = 1.1
    controls.maxDistance = 12
    const draw = () => renderer.render(scene, camera)
    const resize = new ResizeObserver(() => {
        const { clientWidth: w, clientHeight: h } = canvas
        if (!w || !h) return
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.fov = (2 * Math.atan(Math.tan(Math.PI / 10) / Math.min(1, camera.aspect)) * 180) / Math.PI
        camera.updateProjectionMatrix()
        draw()
    })
    resize.observe(canvas)
    const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Home') controls.reset()
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
            controls.rotateLeft(e.key === 'ArrowLeft' ? 0.15 : -0.15)
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
            controls.rotateUp(e.key === 'ArrowUp' ? 0.15 : -0.15)
        else return
        e.preventDefault()
        controls.update()
    }
    canvas.addEventListener('keydown', onKey)
    controls.addEventListener('change', draw)
    draw()
    return () => {
        resize.disconnect()
        canvas.removeEventListener('keydown', onKey)
        controls.removeEventListener('change', draw)
        controls.dispose()
        gltf.scene.traverse((obj) => {
            if (obj instanceof Mesh) {
                obj.geometry.dispose()
                for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
                    for (const entry of Object.values(material)) if (entry instanceof Texture) entry.dispose()
                    material.dispose()
                }
            }
        })
        renderer.dispose()
    }
}
