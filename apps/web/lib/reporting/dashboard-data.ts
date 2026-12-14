import 'server-only';

import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import {
    deliveryPerformanceReportResponseSchema,
    expensePerformanceReportResponseSchema,
    financePerformanceReportResponseSchema,
    flockPerformanceReportResponseSchema,
    inventoryPerformanceReportResponseSchema,
    salesPerformanceReportResponseSchema,
} from '@ancastle/validation';
import { AuthUnavailableError } from '@/lib/auth/errors';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { previousDashboardPeriod } from './dashboard';

type ReportState<T> = { status: 'ready'; value: T } | { status: 'unavailable'; message: string };

type SalesReport = z.infer<typeof salesPerformanceReportResponseSchema>['data']['report'];
type FinanceReport = z.infer<typeof financePerformanceReportResponseSchema>['data']['report'];
type ExpenseReport = z.infer<typeof expensePerformanceReportResponseSchema>['data']['report'];
type InventoryReport = z.infer<typeof inventoryPerformanceReportResponseSchema>['data']['report'];
type FlockReport = z.infer<typeof flockPerformanceReportResponseSchema>['data']['report'];
type DeliveryReport = z.infer<typeof deliveryPerformanceReportResponseSchema>['data']['report'];

export interface ExecutiveDashboardReports {
    sales: ReportState<SalesReport> | null;
    previousSales: ReportState<SalesReport> | null;
    finance: ReportState<FinanceReport> | null;
    previousFinance: ReportState<FinanceReport> | null;
    expenses: ReportState<ExpenseReport> | null;
    previousExpenses: ReportState<ExpenseReport> | null;
    inventory: ReportState<InventoryReport> | null;
    flocks: ReportState<FlockReport> | null;
    delivery: ReportState<DeliveryReport> | null;
}

async function readReport<T>(load: () => Promise<T>): Promise<ReportState<T>> {
    try {
        return { status: 'ready', value: await load() };
    } catch (error) {
        unstable_rethrow(error);
        if (error instanceof ManagementApiError) {
            return {
                status: 'unavailable',
                message:
                    error.status === 403
                        ? 'This report is unavailable with your current access.'
                        : error.message,
            };
        }
        if (error instanceof AuthUnavailableError) {
            return {
                status: 'unavailable',
                message: 'Report data is temporarily unavailable. Reload to try again.',
            };
        }
        throw error;
    }
}

function query(period: { fromDate: string; toDate: string }) {
    return new URLSearchParams({ ...period, page: '1', pageSize: '1' }).toString();
}

export async function loadExecutiveDashboardReports(input: {
    organizationId: string;
    farmId: string | null;
    permissions: string[];
    period: { fromDate: string; toDate: string };
}): Promise<ExecutiveDashboardReports> {
    const { organizationId, farmId, permissions, period } = input;
    const allowed = (...required: string[]) =>
        required.every((value) => permissions.includes(value));
    const orgBase = `organizations/${organizationId}/reports`;
    const farmBase = farmId ? `organizations/${organizationId}/farms/${farmId}/reports` : null;
    const currentQuery = query(period);
    const previousQuery = query(previousDashboardPeriod(period));
    const canReadExpenseSummary = allowed('expense:read');
    const canAggregateAcrossFarms = permissions.includes('farm:access-all');
    const farmUnavailable = (): ReportState<never> => ({
        status: 'unavailable',
        message: 'Choose an accessible farm from the workspace navigation to view this report.',
    });
    const expenseScopeUnavailable = (): ReportState<never> => ({
        status: 'unavailable',
        message: 'Organization-wide expense totals require access to all farms.',
    });

    const [
        sales,
        previousSales,
        finance,
        previousFinance,
        expenses,
        previousExpenses,
        inventory,
        flocks,
        delivery,
    ] = await Promise.all([
        allowed('order:read', 'fulfilment:read')
            ? readReport(
                  async () =>
                      (
                          await managementApi(
                              `${orgBase}/sales?${currentQuery}`,
                              salesPerformanceReportResponseSchema,
                          )
                      ).data.report,
              )
            : null,
        allowed('order:read', 'fulfilment:read')
            ? readReport(
                  async () =>
                      (
                          await managementApi(
                              `${orgBase}/sales?${previousQuery}`,
                              salesPerformanceReportResponseSchema,
                          )
                      ).data.report,
              )
            : null,
        allowed('invoice:read', 'payment:read', 'receivable:read')
            ? readReport(
                  async () =>
                      (
                          await managementApi(
                              `${orgBase}/finance?${currentQuery}`,
                              financePerformanceReportResponseSchema,
                          )
                      ).data.report,
              )
            : null,
        allowed('invoice:read', 'payment:read', 'receivable:read')
            ? readReport(
                  async () =>
                      (
                          await managementApi(
                              `${orgBase}/finance?${previousQuery}`,
                              financePerformanceReportResponseSchema,
                          )
                      ).data.report,
              )
            : null,
        canReadExpenseSummary && canAggregateAcrossFarms
            ? readReport(
                  async () =>
                      (
                          await managementApi(
                              `${orgBase}/expenses?${currentQuery}`,
                              expensePerformanceReportResponseSchema,
                          )
                      ).data.report,
              )
            : canReadExpenseSummary
              ? expenseScopeUnavailable()
              : null,
        canReadExpenseSummary && canAggregateAcrossFarms
            ? readReport(
                  async () =>
                      (
                          await managementApi(
                              `${orgBase}/expenses?${previousQuery}`,
                              expensePerformanceReportResponseSchema,
                          )
                      ).data.report,
              )
            : canReadExpenseSummary
              ? expenseScopeUnavailable()
              : null,
        allowed('inventory:read')
            ? farmBase
                ? readReport(
                      async () =>
                          (
                              await managementApi(
                                  `${farmBase}/inventory?page=1&pageSize=1`,
                                  inventoryPerformanceReportResponseSchema,
                              )
                          ).data.report,
                  )
                : Promise.resolve(farmUnavailable())
            : null,
        allowed('flock:read')
            ? farmBase
                ? readReport(
                      async () =>
                          (
                              await managementApi(
                                  `${farmBase}/flocks?page=1&pageSize=1`,
                                  flockPerformanceReportResponseSchema,
                              )
                          ).data.report,
                  )
                : Promise.resolve(farmUnavailable())
            : null,
        allowed('delivery-directory:read', 'expense:read')
            ? farmBase
                ? readReport(
                      async () =>
                          (
                              await managementApi(
                                  `${farmBase}/delivery?${currentQuery}`,
                                  deliveryPerformanceReportResponseSchema,
                              )
                          ).data.report,
                  )
                : Promise.resolve(farmUnavailable())
            : null,
    ]);

    return {
        sales,
        previousSales,
        finance,
        previousFinance,
        expenses,
        previousExpenses,
        inventory,
        flocks,
        delivery,
    };
}
