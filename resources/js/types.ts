export type Shape = 'round' | 'square' | 'cat-eye' | 'aviator'

export interface Frame {
    id: number
    sku: string
    name: string
    shape: Shape
    color: string
    finish: string
    sun: boolean
    price: number
    stock: number
    active: boolean
    material: string
    fit: string
    description: string
}

export type User = {
    id: number
    name: string
    email: string
    role: 'owner' | 'staff' | 'customer'
}

export type BagItem = {
    frame: Frame
    quantity: number
    variants?: Pick<
        import('./catalog').Variant,
        'id' | 'sku' | 'finish' | 'fit' | 'size' | 'price' | 'stock'
    >[]
}

export type Shared = {
    hostedDemo: boolean
    saved: number[]
    preferredBranch: number | null
    bagItems: BagItem[]
    shop: import('./catalog').Shop
    workspace: {
        branch_id: number | null
        permissions: string[]
        branches: { id: number; name: string }[]
        switchable: boolean
        combined: boolean
        reports: boolean
    } | null
    unread: number
    auth: { user: User | null }
    success: string | null
    bagCount: number
    bag: Record<number, number>
    errors: Record<string, string>
}

export * from './region'

export type FaceWidth = 'narrow' | 'medium' | 'wide'

export interface ParsedFit {
    lens: number
    bridge: number
    temple: number
    totalWidth: number
    faceWidth: FaceWidth
}

export function parseFit(fit: string): ParsedFit {
    const parts = fit.split(/[-–]/).map((part) => Number.parseInt(part.trim(), 10))
    const lens = Number.isFinite(parts[0]) ? parts[0] : 51
    const bridge = Number.isFinite(parts[1]) ? parts[1] : 19
    const temple = Number.isFinite(parts[2]) ? parts[2] : 145
    const totalWidth = lens * 2 + bridge + 16
    const faceWidth: FaceWidth = totalWidth <= 133 ? 'narrow' : totalWidth >= 143 ? 'wide' : 'medium'
    return { lens, bridge, temple, totalWidth, faceWidth }
}
