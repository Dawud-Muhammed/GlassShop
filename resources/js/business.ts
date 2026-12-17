export type BusinessSettings = {
    legal_name: string
    business_id: string
    primary: string
    accent: string
    typography: 'DM Sans' | 'Georgia' | 'System'
    heroUrl: string | null
    footer: string
    size_guide: string
    dimensions: {
        lens_width: string
        bridge_width: string
        temple_length: string
        lens_height: string
        frame_width: string
    }
    services: string
    closures: string
    handover_policy: string
    fitting: string
    preparation: string
    delivery_areas: string
    delivery_fee: number
    address_required: boolean
    postal_required: boolean
    postal_label: string
    time_zone: string
    storage_zone: string
    country: string
    currency: string
    precision: number
    dial_code: string
    decimal_separator: string
    group_separator: string
    date_format: string
    clock: number
    week_start: number
    tax_label: string
    tax_bps: number
    tax_inclusive: boolean
    rounding: 'half_up' | 'half_even' | 'down'
    invoice_prefix: string
    receipt_footer: string
    lens_options: { id: string; label: string; amount: number }[]
    public_url: string | null
    setup_pending: boolean
}
