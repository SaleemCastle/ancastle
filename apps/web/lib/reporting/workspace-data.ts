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
import { periodReport, reportOptions, type ReportType } from './workspace';

type ReportState<T> = { status: 'ready'; value: T } | { status: 'unavailable'; message: string };
type InventoryReport = z.infer<typeof inventoryPerformanceReportResponseSchema>['data']['report'];
type FlockReport = z.infer<typeof flockPerformanceReportResponseSchema>['data']['report'];
type SalesReport = z.infer<typeof salesPerformanceReportResponseSchema>['data']['report'];
type FinanceReport = z.infer<typeof financePerformanceReportResponseSchema>['data']['report'];
type ExpenseReport = z.infer<typeof expensePerformanceReportResponseSchema>['data']['report'];
type DeliveryReport = z.infer<typeof deliveryPerformanceReportResponseSchema>['data']['report'];

export type WorkspaceReportResult =
    | { type: 'inventory'; current: ReportState<InventoryReport>; previous: null }
    | { type: 'flocks'; current: ReportState<FlockReport>; previous: null }
    | {
          type: 'sales';
          current: ReportState<SalesReport>;
          previous: ReportState<SalesReport>;
      }
    | {
          type: 'finance';
          current: ReportState<FinanceReport>;
          previous: ReportState<FinanceReport>;
      }
    | {
          type: 'expenses';
          current: ReportState<ExpenseReport>;
          previous: ReportState<ExpenseReport>;
      }
    | {
          type: 'delivery';
          current: ReportState<DeliveryReport>;
          previous: ReportState<DeliveryReport>;
      };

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
        if (error instanceof AuthUnavailableError)
            return {
                status: 'unavailable',
                message: 'Report data is temporarily unavailable. Reload to try again.',
            };
        throw error;
    }
}

function query(params: Record<string, string | number>) {
    return new URLSearchParams(
        Object.entries(params).map(([key, value]) => [key, String(value)]),
    ).toString();
}

export async function loadWorkspaceReport(input: {
    type: ReportType;
    organizationId: string;
    farmId: string | null;
    permissions: string[];
    page: number;
    pageSize: number;
    period: { fromDate: string; toDate: string } | null;
    asOfDate: string | null;
}): Promise<WorkspaceReportResult> {
    const option = reportOptions(input.permissions).find((entry) => entry.type === input.type);
    if (option?.unavailableReason) {
        const unavailable = { status: 'unavailable' as const, message: option.unavailableReason };
        if (input.type === 'expenses')
            return { type: 'expenses', current: unavailable, previous: unavailable };
    }
    if (!option) throw new ManagementApiError('FORBIDDEN', undefined, 403);
    if (option.farmScoped && !input.farmId) {
        const unavailable = {
            status: 'unavailable' as const,
            message: 'Choose an accessible farm from the workspace navigation to view this report.',
        };
        if (input.type === 'inventory')
            return { type: 'inventory', current: unavailable, previous: null };
        if (input.type === 'flocks')
            return { type: 'flocks', current: unavailable, previous: null };
        return { type: 'delivery', current: unavailable, previous: unavailable };
    }

    const organizationId = input.organizationId;
    const queryPage = { page: input.page, pageSize: input.pageSize };
    const organizationBase = `organizations/${organizationId}/reports`;
    const farmBase = `organizations/${organizationId}/farms/${input.farmId}/reports`;
    const period = input.period;
    const previous = period ? previousDashboardPeriod(period) : null;
    const periodQuery = period ? { ...period, ...queryPage } : queryPage;
    const previousQuery = previous ? { ...previous, ...queryPage } : queryPage;

    switch (input.type) {
        case 'inventory': {
            const current = await readReport(
                async () =>
                    (
                        await managementApi(
                            `${farmBase}/inventory?${query(queryPage)}`,
                            inventoryPerformanceReportResponseSchema,
                        )
                    ).data.report,
            );
            return { type: 'inventory', current, previous: null };
        }
        case 'flocks': {
            const current = await readReport(
                async () =>
                    (
                        await managementApi(
                            `${farmBase}/flocks?${query({
                                ...queryPage,
                                ageAndMaturityAsOfDate: input.asOfDate ?? '',
                            })}`,
                            flockPerformanceReportResponseSchema,
                        )
                    ).data.report,
            );
            return { type: 'flocks', current, previous: null };
        }
        case 'sales': {
            const [current, previousResult] = await Promise.all([
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${organizationBase}/sales?${query(periodQuery)}`,
                                salesPerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${organizationBase}/sales?${query(previousQuery)}`,
                                salesPerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
            ]);
            return { type: 'sales', current, previous: previousResult };
        }
        case 'finance': {
            const [current, previousResult] = await Promise.all([
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${organizationBase}/finance?${query(periodQuery)}`,
                                financePerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${organizationBase}/finance?${query(previousQuery)}`,
                                financePerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
            ]);
            return { type: 'finance', current, previous: previousResult };
        }
        case 'expenses': {
            const [current, previousResult] = await Promise.all([
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${organizationBase}/expenses?${query(periodQuery)}`,
                                expensePerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${organizationBase}/expenses?${query(previousQuery)}`,
                                expensePerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
            ]);
            return { type: 'expenses', current, previous: previousResult };
        }
        case 'delivery': {
            const [current, previousResult] = await Promise.all([
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${farmBase}/delivery?${query(periodQuery)}`,
                                deliveryPerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
                readReport(
                    async () =>
                        (
                            await managementApi(
                                `${farmBase}/delivery?${query(previousQuery)}`,
                                deliveryPerformanceReportResponseSchema,
                            )
                        ).data.report,
                ),
            ]);
            return { type: 'delivery', current, previous: previousResult };
        }
    }
}

export function hasReportAccess(type: ReportType, permissions: string[]): boolean {
    const option = reportOptions(permissions).find((entry) => entry.type === type);
    return Boolean(option && !option.unavailableReason);
}

export function isPeriodReport(type: ReportType): boolean {
    return periodReport(type);
}
