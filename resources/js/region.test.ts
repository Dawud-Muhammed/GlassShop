import { describe, expect, it } from 'vitest'
import { major, minor, money, currencyStep, stamp, calendarDate } from './region'

describe('Regional presentation', () => {
    it('honors currency precision and stored amounts without binary arithmetic', () => {
        expect(money(450000)).toBe('4,500 ETB')
        expect(money(123456, { currency: 'AED' })).toBe('1,234.56 AED')
        expect(
            money(-99999005, { currency: 'KWD', precision: 3, group_separator: '.', decimal_separator: ',' }),
        ).toBe('-99.999,005 KWD')
        expect(money('123456789123456789012', { currency: 'GBP' })).toBe('1,234,567,891,234,567,890.12 GBP')
        expect(minor('-0.005', { precision: 3 })).toBe(-5)
        expect(minor('123', { precision: 0 })).toBe(123)
        expect(major(12550)).toBe('125.50')
        expect(currencyStep({ precision: 0 })).toBe('1')
        expect(currencyStep({ precision: 3 })).toBe('0.001')
        expect(() => minor('5.005')).toThrow()
        expect(() => minor('1e5')).toThrow()
    })

    it('reads UTC, legacy database timestamps and both London autumn clock occurrences', () => {
        expect(calendarDate('2026-03-29', { date_format: 'd M Y', time_zone: 'America/New_York' })).toBe(
            '29 Mar 2026',
        )
        const london = { time_zone: 'Europe/London', storage_zone: 'UTC', date_format: 'Y-m-d' }
        expect(stamp('2026-10-25 00:30:00', london)).toContain('2026-10-25 01:30')
        expect(stamp('2026-10-25T01:30:00Z', london)).toContain('2026-10-25 01:30')
        expect(stamp('2026-03-29 01:00:00', london)).toContain('2026-03-29 02:00')
        expect(stamp('2026-03-29 04:00:00', { ...london, storage_zone: 'Africa/Addis_Ababa' })).toContain(
            '2026-03-29 02:00',
        )
        expect(stamp('2026-03-29T01:00:00Z', { time_zone: 'Asia/Dubai', clock: 12 })).toContain(
            '29/03/2026 05:00 AM',
        )
    })
})
