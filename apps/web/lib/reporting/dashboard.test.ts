import { describe, expect, it } from 'vitest';
import {
    dashboardPeriod,
    formatCount,
    formatJmd,
    jamaicaCalendarDate,
    jmdPeriodDelta,
    previousDashboardPeriod,
    trendBarPercent,
} from './dashboard';

describe('executive dashboard helpers', () => {
    it('defaults to the latest 30 inclusive Jamaica calendar dates', () => {
        const now = new Date('2026-12-14T04:30:00.000Z');
        expect(jamaicaCalendarDate(now)).toBe('2026-12-13');
        expect(dashboardPeriod({}, now)).toEqual({
            success: true,
            fromDate: '2026-11-14',
            toDate: '2026-12-13',
        });
    });

    it('rejects partial, duplicated, reversed, and overlong date filters', () => {
        expect(dashboardPeriod({ fromDate: '2026-12-01' }).success).toBe(false);
        expect(
            dashboardPeriod({
                fromDate: ['2026-12-01', '2026-12-02'],
                toDate: '2026-12-31',
            }).success,
        ).toBe(false);
        expect(dashboardPeriod({ fromDate: '2026-12-31', toDate: '2026-12-01' }).success).toBe(
            false,
        );
        expect(dashboardPeriod({ fromDate: '2025-12-30', toDate: '2026-12-31' }).success).toBe(
            false,
        );
    });

    it('formats JMD exactly without converting through a floating-point number', () => {
        expect(formatJmd('12345678901234567890.07')).toBe('JMD $12,345,678,901,234,567,890.07');
        expect(formatJmd('-0.05')).toBe('JMD -$0.05');
        expect(formatJmd('1.2')).toBe('Unavailable');
        expect(formatCount('9007199254740993')).toBe('9,007,199,254,740,993');
        expect(formatCount('-1')).toBe('Unavailable');
    });

    it('builds an equal-length prior period and calculates exact JMD deltas', () => {
        expect(previousDashboardPeriod({ fromDate: '2026-11-14', toDate: '2026-12-13' })).toEqual({
            fromDate: '2026-10-15',
            toDate: '2026-11-13',
        });
        expect(jmdPeriodDelta('12345678901234567890.07', '0.02')).toBe('+12345678901234567890.05');
        expect(jmdPeriodDelta('10.00', '12.99')).toBe('-2.99');
        expect(jmdPeriodDelta('2.00', '2.00')).toBe('0.00');
        expect(jmdPeriodDelta('1.2', '1.00')).toBeNull();
    });

    it('scales trend bars with exact integer counts and handles empty trends', () => {
        expect(trendBarPercent('5', BigInt(10))).toBe(50);
        expect(trendBarPercent('10', BigInt(10))).toBe(100);
        expect(trendBarPercent('2', BigInt(0))).toBe(0);
        expect(trendBarPercent('-1', BigInt(10))).toBe(0);
    });
});
