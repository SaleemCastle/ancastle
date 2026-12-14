import { describe, expect, it } from 'vitest';
import {
    canViewAnyReport,
    periodReport,
    reportOptions,
    selectedReport,
    workspacePage,
    workspacePeriod,
} from './workspace';

describe('report workspace filters and authorization navigation', () => {
    it('shows only complete permission sets and flags an unsafe organization expense aggregate', () => {
        const options = reportOptions([
            'order:read',
            'expense:read',
            'inventory:read',
            'delivery-directory:read',
        ]);
        expect(options.map((option) => option.type)).toEqual(['inventory', 'expenses', 'delivery']);
        expect(options.find((option) => option.type === 'expenses')?.unavailableReason).toContain(
            'all farms',
        );
        expect(canViewAnyReport([])).toBe(false);
        expect(
            reportOptions(['order:read', 'fulfilment:read']).map((option) => option.type),
        ).toEqual(['sales']);
        expect(
            reportOptions(['expense:read', 'farm:access-all']).find(
                (option) => option.type === 'expenses',
            )?.unavailableReason,
        ).toBeUndefined();
    });

    it('validates report selection, inclusive periods, and table pagination', () => {
        const options = reportOptions(['order:read', 'fulfilment:read']);
        expect(selectedReport({}, options)).toBe('sales');
        expect(selectedReport({ report: 'finance' }, options)).toBeNull();
        expect(selectedReport({ report: 'sales' }, options)).toBe('sales');
        expect(workspacePage({ page: '2', pageSize: '50' })).toMatchObject({
            success: true,
            page: 2,
            pageSize: 50,
        });
        expect(workspacePage({ page: '-1' }).success).toBe(false);
        expect(
            workspacePeriod(
                { report: 'sales', fromDate: '2026-11-14', toDate: '2026-12-13' },
                new Date('2026-12-14T12:00:00Z'),
            ),
        ).toMatchObject({
            success: true,
            period: { fromDate: '2026-11-14', toDate: '2026-12-13' },
        });
        expect(workspacePeriod({ report: 'sales', fromDate: '2026-11-14' }).success).toBe(false);
    });

    it('does not claim historic comparisons for current-state inventory or flock metrics', () => {
        expect(periodReport('sales')).toBe(true);
        expect(periodReport('delivery')).toBe(true);
        expect(periodReport('inventory')).toBe(false);
        expect(periodReport('flocks')).toBe(false);
        expect(workspacePeriod({ report: 'inventory' })).toMatchObject({
            success: true,
            period: null,
            asOfDate: null,
        });
    });
});
