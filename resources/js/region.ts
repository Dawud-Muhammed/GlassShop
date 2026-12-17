export type Region = {
    country: string
    currency: string
    precision: number
    time_zone: string
    storage_zone: string
    decimal_separator: string
    group_separator: string
    dial_code: string
    date_format: string
    clock: number
}

export const legacyRegion: Region = {
    country: 'ET',
    currency: 'ETB',
    precision: 2,
    time_zone: 'Africa/Addis_Ababa',
    storage_zone: 'Africa/Addis_Ababa',
    decimal_separator: '.',
    group_separator: ',',
    dial_code: '+251',
    date_format: 'd/m/Y',
    clock: 24,
}

let current = legacyRegion
export const region = () => current
export function setRegion(shop: Partial<Region>) {
    current = { ...legacyRegion, ...shop }
}

/** Serialize minor units without binary decimal arithmetic, including PostgreSQL sum(bigint) strings. */
export function major(value: number | string, shop: Partial<Region> = current) {
    const precision = shop.precision ?? current.precision
    const digits = String(value)
        .replace(/^-/, '')
        .padStart(precision + 1, '0')
    const amount = precision ? digits.slice(0, -precision) + '.' + digits.slice(-precision) : digits
    return String(value).startsWith('-') ? '-' + amount : amount
}

export function minor(value: string, shop: Partial<Region> = current) {
    const precision = shop.precision ?? current.precision
    const [whole, fraction = ''] = value.trim().split('.')
    if (!/^-?\d+(?:\.\d+)?$/.test(value.trim()) || fraction.length > precision) {
        throw new RangeError('Use up to ' + precision + ' decimal places.')
    }
    const result = Number(whole + fraction.padEnd(precision, '0'))
    if (!Number.isSafeInteger(result)) throw new RangeError('Amount is too large.')
    return result
}

export const currencyStep = (shop: Partial<Region> = current) => major(1, shop)

export function money(value: number | string, shop: Partial<Region> = current) {
    const [whole, fraction] = major(value, shop).split('.')
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, shop.group_separator ?? current.group_separator)
    const decimal = Number(fraction) ? (shop.decimal_separator ?? current.decimal_separator) + fraction : ''
    return grouped + decimal + ' ' + (shop.currency ?? current.currency)
}

/** A date on a transfer statement is a calendar date, never a UTC instant. */
export function calendarDate(value: string, shop: Partial<Region> = current) {
    const [year, month, day] = value.split('-')
    const date = new Date(value + 'T00:00:00Z')
    if (!Number.isFinite(date.getTime())) return '—'
    const shortMonth = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(date)
    return (shop.date_format ?? current.date_format).replace(
        /[dmMY]/g,
        (code) => ({ d: day, m: month, M: shortMonth, Y: year })[code]!,
    )
}

/** Raw SQL timestamps are in the installation's UTC or legacy Addis Ababa storage zone. */
export function stamp(value: string, shop: Partial<Region> = current) {
    const zone = shop.time_zone ?? current.time_zone
    const twelve = (shop.clock ?? current.clock) === 12
    const normalized = value.replace(' ', 'T')
    const instant = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(normalized) ? normalized : normalized + 'Z')
    if (!Number.isFinite(instant.getTime())) return '—'
    if (!/[zZ]|[+-]\d\d:\d\d$/.test(normalized)) {
        const source = new Intl.DateTimeFormat('en-US', {
            timeZone: shop.storage_zone ?? current.storage_zone,
            timeZoneName: 'longOffset',
        })
            .formatToParts(instant)
            .find((part) => part.type === 'timeZoneName')?.value
        if (source && source !== 'GMT') instant.setTime(Date.parse(normalized + source.slice(3)))
    }
    const format = shop.date_format ?? current.date_format
    const parts = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: format === 'd M Y' ? 'short' : '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: twelve ? 'h12' : 'h23',
        timeZone: zone,
        timeZoneName: 'short',
    }).formatToParts(instant)
    const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    const date = format.replace(/[dmMY]/g, (code) => ({ d: p.day, m: p.month, M: p.month, Y: p.year })[code]!)
    return (
        date +
        ' ' +
        p.hour +
        ':' +
        p.minute +
        (twelve ? ' ' + p.dayPeriod.toUpperCase() : '') +
        ' ' +
        p.timeZoneName
    )
}
