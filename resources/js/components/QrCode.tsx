import QRCode from 'qrcode'
import { useEffect, useState } from 'react'

export function QrCode({ value, size = 128, label }: { value: string; size?: number; label?: string }) {
    const [svgMarkup, setSvgMarkup] = useState('')

    useEffect(() => {
        let active = true
        QRCode.toString(value, {
            type: 'svg',
            margin: 1,
            width: size,
            color: {
                dark: '#06195A',
                light: '#FFFFFF',
            },
        })
            .then((markup) => {
                if (active) setSvgMarkup(markup)
            })
            .catch(() => {
                if (active) setSvgMarkup('')
            })
        return () => {
            active = false
        }
    }, [value, size])

    return (
        <div
            className="qr-box"
            style={{ width: size, height: size }}
            role="img"
            aria-label={label || `QR code for ${value}`}
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
    )
}
