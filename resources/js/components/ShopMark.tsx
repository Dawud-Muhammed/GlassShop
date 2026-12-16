export function ShopMark({ logoUrl }: { logoUrl: string | null }) {
    const style = { height: '1em', maxWidth: '2.6em', width: 'auto', objectFit: 'contain' } as const
    return logoUrl ? (
        <img src={logoUrl} alt="" style={style} />
    ) : (
        <svg
            viewBox="0 0 80 46"
            style={style}
            aria-hidden="true"
            stroke="currentColor"
            fill="none"
            strokeWidth="3.4"
        >
            <circle cx="19" cy="24" r="14" />
            <circle cx="61" cy="24" r="14" />
            <path d="M0 23h5m28 0q7-8 14 0m28 0h5" />
        </svg>
    )
}
