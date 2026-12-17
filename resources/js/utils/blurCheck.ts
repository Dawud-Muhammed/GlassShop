export interface BlurAnalysis {
    sharpnessScore: number
    isBlurry: boolean
    width: number
    height: number
}

/**
 * Estimates image sharpness using variance of the 4-neighbor Laplacian on a downscaled grayscale sample.
 * Scores below ~65 typically indicate motion blur or out-of-focus text on prescription sheets.
 */
export async function analyzeImageSharpness(file: File): Promise<BlurAnalysis | null> {
    if (!file.type.startsWith('image/')) return null

    const url = URL.createObjectURL(file)
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image()
            el.onload = () => resolve(el)
            el.onerror = reject
            el.src = url
        })

        const maxDim = 360
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
        const w = Math.max(32, Math.round(img.width * scale))
        const h = Math.max(32, Math.round(img.height * scale))

        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return null

        ctx.drawImage(img, 0, 0, w, h)
        const { data } = ctx.getImageData(0, 0, w, h)
        const gray = new Float32Array(w * h)
        for (let i = 0; i < w * h; i++) {
            const o = i * 4
            gray[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]
        }

        let sum = 0
        let sumSq = 0
        let count = 0
        for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
                const idx = y * w + x
                const lap = gray[idx - 1] + gray[idx + 1] + gray[idx - w] + gray[idx + w] - 4 * gray[idx]
                sum += lap
                sumSq += lap * lap
                count++
            }
        }

        const mean = sum / Math.max(1, count)
        const variance = sumSq / Math.max(1, count) - mean * mean
        return {
            sharpnessScore: Math.round(variance),
            isBlurry: variance < 65,
            width: img.width,
            height: img.height,
        }
    } catch {
        return null
    } finally {
        URL.revokeObjectURL(url)
    }
}

export interface ManualRxValues {
    odSph: string
    odCyl: string
    odAxis: string
    odAdd: string
    osSph: string
    osCyl: string
    osAxis: string
    osAdd: string
    pd: string
    notes: string
}

/**
 * Renders a crisp high-contrast PNG summary card of manual prescription entries
 * so it can be encrypted and persisted via the standard prescription upload endpoint.
 */
export async function renderManualRxPng(
    rx: ManualRxValues,
    wearerName: string,
    shopName: string,
): Promise<File | null> {
    const canvas = document.createElement('canvas')
    canvas.width = 960
    canvas.height = 540
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    ctx.fillStyle = '#06195A'
    ctx.fillRect(0, 0, canvas.width, 96)

    ctx.fillStyle = '#FFFFFF'
    ctx.font = '600 28px "DM Sans Variable", sans-serif'
    ctx.fillText(`${shopName} — Prescription record`, 44, 58, 872)

    ctx.fillStyle = '#E7194D'
    ctx.fillRect(44, 120, 872, 3)

    ctx.fillStyle = '#06195A'
    ctx.font = '500 22px "DM Sans Variable", sans-serif'
    ctx.fillText(`Wearer ${wearerName}`, 44, 166, 480)
    ctx.fillText(`Pupillary Distance (PD): ${rx.pd || 'Not specified'} mm`, 560, 166, 355)

    const headers = ['EYE', 'SPH (D)', 'CYL (D)', 'AXIS (°)', 'ADD (D)']
    const colX = [44, 190, 350, 510, 670]
    ctx.font = '700 18px "DM Sans Variable", sans-serif'
    headers.forEach((h, idx) => ctx.fillText(h, colX[idx], 235))

    ctx.strokeStyle = '#06195A'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(44, 250)
    ctx.lineTo(916, 250)
    ctx.stroke()

    ctx.font = '500 22px "DM Sans Variable", sans-serif'
    const od = ['OD (Right)', rx.odSph || '—', rx.odCyl || '—', rx.odAxis || '—', rx.odAdd || '—']
    const os = ['OS (Left)', rx.osSph || '—', rx.osCyl || '—', rx.osAxis || '—', rx.osAdd || '—']

    od.forEach((val, idx) => ctx.fillText(val, colX[idx], 300, 136))
    os.forEach((val, idx) => ctx.fillText(val, colX[idx], 360, 136))

    if (rx.notes.trim()) {
        ctx.font = '400 18px "DM Sans Variable", sans-serif'
        ctx.fillText(`Notes: ${rx.notes.trim().slice(0, 88)}`, 44, 440)
    }

    ctx.font = '400 15px "DM Sans Variable", sans-serif'
    ctx.fillStyle = '#38508A'
    ctx.fillText(`Submitted via ${shopName} checkout. A dash means this value was left blank.`, 44, 498, 872)

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return null
    return new File([blob], 'manual-prescription.png', { type: 'image/png' })
}
