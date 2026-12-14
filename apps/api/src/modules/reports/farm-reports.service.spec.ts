import { Prisma } from '../../generated/prisma/client.js';
import { FarmReportsService } from './farm-reports.service.js';

describe('FarmReportsService', () => {
  it('reports delivery run and stop outcomes with separate occurrence-date costs in one exact snapshot', async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          {
            runCount: '2',
            plannedRunCount: '0',
            readyRunCount: '0',
            inTransitRunCount: '0',
            completedRunCount: '1',
            partiallyCompletedRunCount: '1',
            failedRunCount: '0',
            cancelledRunCount: '0',
            terminalRunCount: '2',
            stopCount: '3',
            completedStopCount: '2',
            partiallyCompletedStopCount: '1',
            failedStopCount: '0',
            onTimeEligibleStopCount: '2',
            onTimeCompletedStopCount: '1',
          },
        ])
        .mockResolvedValueOnce([
          {
            scheduledDate: '2026-12-10',
            runCount: '2',
            completedRunCount: '1',
            partiallyCompletedRunCount: '1',
            failedRunCount: '0',
            stopCount: '3',
            completedStopCount: '2',
            partiallyCompletedStopCount: '1',
            failedStopCount: '0',
          },
        ])
        .mockResolvedValueOnce([{ amountJmd: '20.00' }])
        .mockResolvedValueOnce([
          { occurredOn: '2026-12-10', amountJmd: '20.00' },
        ])
        .mockResolvedValueOnce([
          {
            deliveryRunId: '00000000-0000-4000-8000-000000000003',
            scheduledDate: '2026-12-10',
            amountJmd: '20.00',
          },
        ]),
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const farms = { resolve: vi.fn().mockResolvedValue(undefined) };
    const service = new FarmReportsService(
      prisma as never,
      farms as never,
      {} as never,
    );
    const result = await service.deliveryPerformance(
      { organizationId: 'org-a' } as never,
      'farm-a',
      { fromDate: '2026-12-01', toDate: '2026-12-31', page: 1, pageSize: 20 },
    );

    expect(farms.resolve).toHaveBeenCalledWith(
      { organizationId: 'org-a' },
      'farm-a',
    );
    const firstQueryArguments = tx.$queryRaw.mock.calls[0] as unknown[];
    expect(firstQueryArguments.slice(1)).toContain('org-a');
    expect(firstQueryArguments.slice(1)).toContain('farm-a');
    expect(result.report.summary).toMatchObject({
      runCount: '2',
      terminalRunCount: '2',
      stopCount: '3',
      completedStopCount: '2',
      partiallyCompletedStopCount: '1',
      attributedPostedRunCostsJmd: '20.00',
      onTimeCompletionRate: {
        availability: 'AVAILABLE',
        value: '50.00',
        unit: 'PERCENTAGE_POINTS',
      },
    });
    expect(result.report.byScheduledDate).toHaveLength(1);
    expect(result.report.costsByRun).toHaveLength(1);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(5);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
  });

  it('reports posted costs separately from current net expense payments and withholds unsupported profitability', async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          {
            postedExpenseCount: '2',
            recognizedCostJmd: '150.00',
            farmAttributedCostJmd: '100.00',
            sharedUnallocatedCostJmd: '50.00',
            recordedCashPaymentsJmd: '75.00',
            undatedCashPaymentsJmd: '10.00',
          },
        ])
        .mockResolvedValueOnce([
          {
            categoryId: 'category-a',
            categoryName: 'Feed',
            amountJmd: '100.00',
          },
        ])
        .mockResolvedValueOnce([
          { farmId: 'farm-a', farmName: 'Farm A', amountJmd: '100.00' },
        ]),
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new FarmReportsService(
      prisma as never,
      {} as never,
      {} as never,
    );
    const result = await service.expensePerformance(
      { organizationId: 'org-a' } as never,
      { fromDate: '2026-12-01', toDate: '2026-12-31', page: 1, pageSize: 20 },
    );

    expect(result.report).toMatchObject({
      costRecognition: 'POSTED_EXPENSE_OCCURRENCE_DATE',
      summary: {
        recognizedCostJmd: '150.00',
        farmAttributedCostJmd: '100.00',
        sharedUnallocatedCostJmd: '50.00',
        recordedCashPaymentsJmd: '75.00',
        undatedCashPaymentsJmd: '10.00',
        flockAttributedCost: {
          availability: 'UNAVAILABLE',
          value: null,
          reason: 'BASIS_NOT_APPROVED',
        },
        profitability: {
          availability: 'UNAVAILABLE',
          value: null,
          reason: 'BASIS_NOT_APPROVED',
        },
      },
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
  });

  it('aggregates order snapshots separately from accessible-farm fulfilments in one exact snapshot', async () => {
    const tx = {
      farm: { findMany: vi.fn().mockResolvedValue([{ id: 'farm-a' }]) },
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          {
            confirmedCount: '1',
            cancelledCount: '0',
            confirmedValue: '100.00',
            fulfilledValue: '50.00',
          },
        ])
        .mockResolvedValueOnce([
          {
            customerId: '00000000-0000-4000-8000-000000000001',
            customerCode: 'CUS-1',
            customerName: 'Customer',
            confirmedOrderCount: '1',
            confirmedOrderValueJmd: '100.00',
            fulfilledValueJmd: '50.00',
            totalItems: 1n,
          },
        ])
        .mockResolvedValueOnce([
          {
            productId: '00000000-0000-4000-8000-000000000002',
            productCode: 'PRD-1',
            productName: 'Eggs',
            kind: 'PRODUCE',
            unit: 'EACH',
            orderedQuantity: '10.000',
            fulfilledQuantity: '5.000',
            confirmedOrderValueJmd: '100.00',
            fulfilledValueJmd: '50.00',
            totalItems: 1n,
          },
        ]),
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const farms = {
      farmWhere: vi.fn().mockReturnValue({ organizationId: 'org-a' }),
    };
    const service = new FarmReportsService(
      prisma as never,
      farms as never,
      {} as never,
    );
    const result = await service.salesPerformance(
      { organizationId: 'org-a' } as never,
      { page: 1, pageSize: 20 },
    );

    expect(result.report).toMatchObject({
      fulfilmentFarmScope: 'ACCESSIBLE_FARMS',
      summary: {
        confirmedOrderCount: '1',
        cancelledOrderCount: '0',
        confirmedOrderValueJmd: '100.00',
        fulfilledValueJmd: '50.00',
      },
      customers: [{ fulfilledValueJmd: '50.00' }],
      products: [{ orderedQuantity: '10.000', fulfilledQuantity: '5.000' }],
    });
    expect(farms.farmWhere).toHaveBeenCalledWith({ organizationId: 'org-a' });
    expect(tx.farm.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-a' },
      select: { id: true },
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
  });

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

  it('returns exact finance totals from a tenant-scoped historical snapshot', async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          {
            issuedInvoiceCount: '1',
            invoicedRevenueJmd: '100.00',
            verifiedReceiptCount: '1',
            verifiedReceiptsJmd: '25.00',
            reversedPaymentCount: '0',
            reversedPaymentsJmd: '0.00',
            customerCount: '21',
            outstandingInvoiceCount: '1',
            outstandingJmd: '75.00',
            overdueJmd: '0.00',
            overAllocatedInvoiceCount: '0',
            overAllocatedJmd: '0.00',
            unappliedVerifiedCashJmd: '0.00',
            currentJmd: '75.00',
            days1To30Jmd: '0.00',
            days31To60Jmd: '0.00',
            days61To90Jmd: '0.00',
            over90Jmd: '0.00',
          },
        ])
        .mockResolvedValueOnce([]),
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new FarmReportsService(
      prisma as never,
      {} as never,
      {} as never,
    );

    const result = await service.financePerformance(
      { organizationId: 'org-a' } as never,
      { asOfDate: '2026-11-30', page: 3, pageSize: 20 },
    );

    expect(result.report.summary).toMatchObject({
      invoicedRevenueJmd: '100.00',
      verifiedReceiptsJmd: '25.00',
      reversedPaymentsJmd: '0.00',
      netCashMovementJmd: '25.00',
      outstandingJmd: '75.00',
      unappliedVerifiedCashJmd: '0.00',
      aging: { currentJmd: '75.00', over90Jmd: '0.00' },
    });
    expect(result.report.pagination).toEqual({
      page: 3,
      pageSize: 20,
      totalItems: 21,
      totalPages: 2,
    });
    expect(result.report.integrityStatus).toBe('HISTORICAL_PREFLIGHT_PENDING');
    expect(result.metadata).toMatchObject({
      dateMode: 'AS_OF_DATE',
      asOfDate: '2026-11-30',
      timeZone: 'America/Jamaica',
      consistentSnapshot: true,
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
    const query = tx.$queryRaw.mock.calls[0]![0] as Prisma.Sql;
    expect(query.values).toContain('org-a');
    expect(query.values).toContain('2026-11-30');
    const customerQuery = tx.$queryRaw.mock.calls[1]![0] as Prisma.Sql;
    expect(customerQuery.values).toContain('org-a');
  });
});

