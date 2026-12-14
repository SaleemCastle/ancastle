import { Prisma } from '../../generated/prisma/client.js';
import { FarmReportsService } from './farm-reports.service.js';

describe('FarmReportsService', () => {
  it('distinguishes no inventory history from a known zero balance and scopes movements', async () => {
    const itemId = 'item-without-movements';
    const zeroItemId = 'item-with-zero-net-stock';
    const tx = {
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: itemId,
            code: 'A',
            name: 'A',
            unit: 'KG',
            category: 'FEED',
            lowStockThreshold: null,
          },
          {
            id: zeroItemId,
            code: 'B',
            name: 'B',
            unit: 'KG',
            category: 'FEED',
            lowStockThreshold: new Prisma.Decimal('1.250'),
          },
        ]),
      },
      inventoryMovement: {
        groupBy: vi
          .fn()
          .mockResolvedValueOnce([
            {
              inventoryItemId: zeroItemId,
              _sum: { quantity: new Prisma.Decimal('0.000') },
              _count: { _all: 2 },
            },
          ])
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([
            {
              inventoryItemId: zeroItemId,
              reason: 'RECEIPT',
              _sum: { quantity: new Prisma.Decimal('5.000') },
            },
            {
              inventoryItemId: zeroItemId,
              reason: 'ISSUE',
              _sum: { quantity: new Prisma.Decimal('-5.000') },
            },
          ]),
      },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const farms = { resolve: vi.fn().mockResolvedValue({ farmId: 'farm-a' }) };
    const service = new FarmReportsService(
      prisma as never,
      farms as never,
      {} as never,
    );
    const context = { organizationId: 'org-a' } as never;

    const result = await service.inventory(context, 'farm-a', 1, 20);

    expect(result.report.rows[0]).toMatchObject({
      item: { id: itemId },
      stockOnHand: null,
      stockAvailability: 'UNAVAILABLE',
      stockReason: 'MISSING_SOURCE_DATA',
      stockStatus: 'UNAVAILABLE',
      movementCount: 0,
      movementQuantities: { RECEIPT: '0', ISSUE: '0', ADJUSTMENT: '0' },
    });
    expect(result.report.rows[1]).toMatchObject({
      item: { id: zeroItemId },
      stockOnHand: '0',
      stockAvailability: 'AVAILABLE',
      stockReason: null,
      stockStatus: 'OUT_OF_STOCK',
      movementCount: 2,
      movementQuantities: { RECEIPT: '5', ISSUE: '-5', ADJUSTMENT: '0' },
    });
    expect(result.report.summary).toMatchObject({
      itemCount: 2,
      outOfStockItemCount: 1,
      unavailableStockItemCount: 1,
    });
    expect(tx.inventoryMovement.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'org-a',
          farmId: 'farm-a',
        }),
      }),
    );
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
  });

  it('passes the explicit Jamaica calendar date through while retaining current flock ledger semantics', async () => {
    const resultRows = [
      { id: 'flock-a', metrics: { ageAndMaturityAsOfDate: '2026-12-13' } },
    ];
    const flocks = {
      list: vi.fn().mockResolvedValue({
        data: resultRows,
        meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
      }),
    };
    const service = new FarmReportsService(
      {} as never,
      {} as never,
      flocks as never,
    );

    const result = await service.flockPerformance(
      { organizationId: 'org-a' } as never,
      'farm-a',
      { page: 1, pageSize: 20, ageAndMaturityAsOfDate: '2026-12-13' },
    );

    expect(flocks.list).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-a' }),
      'farm-a',
      expect.objectContaining({ ageAndMaturityAsOfDate: '2026-12-13' }),
    );
    expect(result.report.rows).toBe(resultRows);
    expect(result.metadata).toMatchObject({
      dateMode: 'CURRENT_STATE',
      asOfDate: null,
      consistentSnapshot: true,
    });
  });
});
