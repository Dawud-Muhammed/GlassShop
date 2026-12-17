import { parseFit, type ParsedFit, type Frame } from './types'

export type Shop = import('./business').BusinessSettings & {
    name: string
    logoUrl: string | null
    iconUrl: string | null
    addresses: string
    contacts: string
    hours: string
    socials: string[]
    about: string
    contact: string
    hero: string[]
    featured: number[]
    featured_model: number | null
    promotion: string
    collections: string[]
    pickup: string
    delivery: string
    delivery_enabled: boolean
    policies: string
}

export type Asset = {
    id: number
    asset: string
    dimensions?: [number, number] | null
    kind: 'photo' | 'model' | 'video'
    cover: boolean
    view: 'front' | 'side' | 'rear' | 'detail'
    alt: string
}
export type Field = { id: number; key: string; label: string; choices: string[] }
export type Product = {
    id: number
    name: string
    slug: string
    status: 'draft' | 'published' | 'archived'
    brand: string | null
    manufacturer: string | null
    category: string | null
    collection: string | null
    material: string
    silhouette: string
    description: string
    warranty: string | null
    uv: string | null
    prescription: boolean | null
    specifications: Record<string, string>
}
export type Variant = Frame & {
    size: string | null
    barcode: string | null
    color_name: string | null
    lens_color: string | null
    lens_type: string | null
    fit_note: string | null
    frame_width: number | null
    lens_height: number | null
    lens_width: number | null
    bridge_width: number | null
    temple_length: number | null
    selling_price: number
    discount_price: number | null
    available: boolean
    media: Asset[]
}
export type Listing = Variant & { product: Product; locations?: { id: number; name: string }[] }
export type ManagedVariant = Variant & { cost?: number | null; branch_units?: number }
export type ManagedProduct = Product & { variants: ManagedVariant[] }

export function fitFor(frame: Variant): ParsedFit {
    const fit = parseFit(frame.fit)
    if (!frame.frame_width) return fit
    const totalWidth = frame.frame_width
    return {
        ...fit,
        totalWidth,
        faceWidth: totalWidth <= 133 ? 'narrow' : totalWidth >= 143 ? 'wide' : 'medium',
    }
}
