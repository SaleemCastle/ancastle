import { describe, expect, it } from 'vitest';
import { formatJamaicaTimestamp, formatJmdAmount } from './finance';
import {
    agingBuckets,
    customerOverdue,
    financeHref,
    jamaicaBusinessDate,
    readCustomerReceivablesQuery,
    readDashboardQuery,
    readStatementQuery,
} from './receivables';

describe('receivables presentation', () => {
    it('formats aggregate values beyond DECIMAL(34,2) and adds only overdue buckets', () => {
        const overdue = customerOverdue({
            current: '10.00',
            days1To30: '99999999999999999999999999999999.99',
            days31To60: '0.01',
            days61To90: '0.09',
            over90: '0.90',
        });
        expect(overdue).toBe('100000000000000000000000000000000.99');
        expect(formatJmdAmount(overdue)).toBe('JMD 100,000,000,000,000,000,000,000,000,000,000.99');
        expect(Object.values(agingBuckets).map(({ label }) => label)).toEqual([
            'Current',
            '1-30 days overdue',
            '31-60 days overdue',
            '61-90 days overdue',
            '91+ days overdue',
        ]);
    });

    it('defaults dates at Jamaica midnight and displays the exact cutoff and offset', () => {
        expect(jamaicaBusinessDate(new Date('2026-12-01T04:59:59.999Z'))).toBe('2026-11-30');
        expect(jamaicaBusinessDate(new Date('2026-12-01T05:00:00.000Z'))).toBe('2026-12-01');
        const exactCutoff = formatJamaicaTimestamp('2026-12-01T04:59:59.999Z');
        expect(exactCutoff).toContain('30 Nov 2026');
        expect(exactCutoff).toContain('23:59:59.999');
        expect(exactCutoff).toContain('GMT-5');
        expect(readStatementQuery({}, '2026-11-30').data).toMatchObject({
            from: '2026-11-01',
            to: '2026-11-30',
        });
        expect(readStatementQuery({ from: '2026-11-30', to: '2026-11-30' }).success).toBe(true);
    });

    it('retains valid filters and rejects ambiguous, malformed and reversed inputs', () => {
        expect(readDashboardQuery({ search: '  ' }).success).toBe(true);
        expect(readDashboardQuery({ search: ['A', 'B'] }).success).toBe(false);
        expect(
            readCustomerReceivablesQuery({ overdue: 'false', agingBucket: 'CURRENT', page: '2' })
                .data,
        ).toMatchObject({ overdue: false, agingBucket: 'CURRENT', page: 2, status: 'UNPAID' });
        expect(readCustomerReceivablesQuery({ overdue: 'maybe' }).success).toBe(false);
        expect(readStatementQuery({ from: '2026-11-30', to: '2026-11-29' }).success).toBe(false);
        expect(readStatementQuery({ asOf: '2026-11-26T12:00:00' }).success).toBe(false);
        expect(
            financeHref('/app/receivables', 'org', { search: 'A&B', overdue: false, page: 2 }),
        ).toBe('/app/receivables?organization=org&search=A%26B&overdue=false&page=2');
    });
});
