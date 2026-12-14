import { beforeEach, describe, expect, it, vi } from 'vitest';

const { managementApi } = vi.hoisted(() => ({ managementApi: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/management/api', () => ({ managementApi }));

import { loadExecutiveDashboardReports } from './dashboard-data';

const period = { fromDate: '2026-11-14', toDate: '2026-12-13' };

describe('loadExecutiveDashboardReports', () => {
    beforeEach(() => managementApi.mockReset().mockResolvedValue({ data: { report: {} } }));

    it('does not request report sections without their full source permissions', async () => {
        const reports = await loadExecutiveDashboardReports({
            organizationId: 'org-a',
            farmId: null,
            permissions: ['order:read', 'invoice:read', 'expense:read', 'inventory:read'],
            period,
        });

        expect(managementApi).not.toHaveBeenCalled();
        expect(reports.sales).toBeNull();
        expect(reports.finance).toBeNull();
        expect(reports.expenses).toMatchObject({
            status: 'unavailable',
            message: expect.stringContaining('access to all farms'),
        });
        expect(reports.inventory).toMatchObject({
            status: 'unavailable',
            message: expect.stringContaining('Choose an accessible farm'),
        });
        expect(reports.flocks).toBeNull();
        expect(reports.delivery).toBeNull();
    });

    it('uses the verified organization and selected farm in report paths', async () => {
        managementApi.mockResolvedValue({ data: { report: {} } });
        await loadExecutiveDashboardReports({
            organizationId: 'org-a',
            farmId: 'farm-a',
            permissions: [
                'order:read',
                'fulfilment:read',
                'invoice:read',
                'payment:read',
                'receivable:read',
                'expense:read',
                'farm:access-all',
                'inventory:read',
                'flock:read',
                'delivery-directory:read',
            ],
            period,
        });

        const paths = managementApi.mock.calls.map(([path]) => path as string);
        expect(paths).toHaveLength(9);
        expect(paths).toContain(
            'organizations/org-a/reports/sales?fromDate=2026-11-14&toDate=2026-12-13&page=1&pageSize=1',
        );
        expect(paths).toContain(
            'organizations/org-a/reports/sales?fromDate=2026-10-15&toDate=2026-11-13&page=1&pageSize=1',
        );
        expect(paths).toContain(
            'organizations/org-a/farms/farm-a/reports/inventory?page=1&pageSize=1',
        );
        expect(paths).toContain(
            'organizations/org-a/farms/farm-a/reports/flocks?page=1&pageSize=1',
        );
        expect(paths).toContain(
            'organizations/org-a/farms/farm-a/reports/delivery?fromDate=2026-11-14&toDate=2026-12-13&page=1&pageSize=1',
        );
        expect(paths.every((path) => !path.includes('farm-b'))).toBe(true);
    });
});
