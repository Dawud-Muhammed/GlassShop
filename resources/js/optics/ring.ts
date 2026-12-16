import {
    BufferGeometry,
    Float32BufferAttribute,
    Mesh,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    Texture,
    WebGLRenderer,
} from 'three'

// Trace the supplied rim so that the tube and its texture register exactly at rest.
// Each spoke spans the transparent outer edges and a rounded glass cross section.
function rimGeometry(image: HTMLImageElement) {
    const size = 512
    const sample = document.createElement('canvas')
    sample.width = sample.height = size
    const context = sample.getContext('2d')!
    context.drawImage(image, 0, 0, size, size)
    const { data } = context.getImageData(0, 0, size, size)
    const position: number[] = []
    const uv: number[] = []
    const index: number[] = []
    const spokes = 384
    const steps = 16
    for (let i = 0; i < spokes; i++) {
        const angle = (i * Math.PI * 2) / spokes
        const dx = Math.cos(angle)
        const dy = Math.sin(angle)
        let near = 0
        let far = 0
        for (let r = 1; r < size; r++) {
            const x = Math.floor(size / 2 + r * dx)
            const y = Math.floor(size / 2 + r * dy)
            if (x < 0 || y < 0 || x >= size || y >= size) break
            if (data[(y * size + x) * 4 + 3] > 48) {
                if (!near) near = r
                far = r
            }
        }
        for (let j = 0; j <= steps; j++) {
            const v = j / steps
            const r = (near - 6 + v * (far - near + 12)) / size
            const x = r * dx
            const y = -r * dy
            const depth = (Math.sin(Math.PI * v) * (far - near)) / (2 * size)
            position.push(x, y, depth + x * 0.28 - y * 0.45)
            uv.push(x + 0.5, y + 0.5)
            if (j < steps) {
                const a = i * (steps + 1) + j
                const b = ((i + 1) % spokes) * (steps + 1) + j
                index.push(a, b, a + 1, a + 1, b, b + 1)
            }
        }
    }
    const mesh = new BufferGeometry()
    mesh.setAttribute('position', new Float32BufferAttribute(position, 3))
    mesh.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    mesh.setIndex(index)
    mesh.computeVertexNormals()
    return mesh
}

export function createRing(canvas: HTMLCanvasElement, image: HTMLImageElement, blue: HTMLImageElement) {
    const context = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
    })
    if (!context) return null
    const renderer = new WebGLRenderer({ canvas, context, alpha: true })
    const scene = new Scene()
    const camera = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 5)
    camera.position.z = 2
    const rim = new Texture(image)
    const environment = new Texture(blue)
    rim.needsUpdate = environment.needsUpdate = true
    const geometry = rimGeometry(image)
    const material = new ShaderMaterial({
        uniforms: { rim: { value: rim }, metal: { value: environment }, strength: { value: 0 } },
        transparent: true,
        vertexShader: `
            varying vec2 st;
            varying vec3 n;
            void main() {
                st = uv;
                n = normalMatrix * normal;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }`,
        fragmentShader: `
            uniform sampler2D rim;
            uniform sampler2D metal;
            uniform float strength;
            varying vec2 st;
            varying vec3 n;
            void main() {
                vec3 normal = normalize(n);
                vec3 ray = refract(vec3(0., 0., -1.), normal, 1. / 1.52);
                vec4 glass = texture2D(rim, st);
                vec3 blue = texture2D(metal, st + ray.xy * .14).rgb;
                float glint = pow(max(0., dot(normal, normalize(vec3(.4, .32, 1.)))), 32.);
                gl_FragColor = vec4(mix(glass.rgb, blue, .12 * strength) + glint * .19 * strength, glass.a);
            }`,
    })
    const mesh = new Mesh(geometry, material)
    scene.add(mesh)
    const fallback = () => {
        image.style.opacity = ''
        canvas.style.opacity = '0'
    }
    const resize = () => {
        const dpr = Math.min(window.devicePixelRatio, 1.5)
        renderer.setSize(
            Math.min(1600, canvas.clientWidth * dpr),
            Math.min(1200, canvas.clientHeight * dpr),
            false,
        )
        renderer.render(scene, camera)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    canvas.addEventListener('webglcontextlost', fallback)
    resize()
    return {
        draw(x: number, y: number) {
            if (context.isContextLost()) return
            const amount = Math.max(Math.abs(x), Math.abs(y))
            if (amount < 0.01) return fallback()
            mesh.rotation.set(-0.044 * y, 0.056 * x, 0.019 * x)
            material.uniforms.strength.value = amount
            renderer.render(scene, camera)
            canvas.style.opacity = '1'
            image.style.opacity = '0'
        },
        dispose() {
            fallback()
            observer.disconnect()
            canvas.removeEventListener('webglcontextlost', fallback)
            geometry.dispose()
            material.dispose()
            rim.dispose()
            environment.dispose()
            renderer.dispose()
        },
    }
}
