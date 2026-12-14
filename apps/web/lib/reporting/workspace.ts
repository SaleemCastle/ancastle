import { paginationQuerySchema } from '@ancastle/validation';
import { z } from 'zod';
import { dashboardPeriod, jamaicaCalendarDate, type DashboardSearch } from './dashboard';

export const REPORT_TYPES = [
    'inventory',
    'flocks',
    'sales',
    'finance',
    'expenses',
    'delivery',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export interface ReportOption {
    type: ReportType;
    label: string;
    description: string;
    farmScoped: boolean;
    unavailableReason?: string;
}

const hasAll = (permissions: string[], required: string[]) =>
    required.every((permission) => permissions.includes(permission));

export function reportOptions(permissions: string[]): ReportOption[] {
    const options: ReportOption[] = [];
    if (permissions.includes('inventory:read'))
        options.push({
            type: 'inventory',
            label: 'Inventory',
            description: 'Current stock, low-stock status, and movement summary.',
            farmScoped: true,
        });
    if (permissions.includes('flock:read'))
        options.push({
            type: 'flocks',
            label: 'Flocks',
            description: 'Current flock population, mortality, age, and feed totals.',
            farmScoped: true,
        });
    if (hasAll(permissions, ['order:read', 'fulfilment:read']))
        options.push({
            type: 'sales',
            label: 'Sales and customers',
            description: 'Confirmed order and fulfilled values with customer/product detail.',
            farmScoped: false,
        });
    if (hasAll(permissions, ['invoice:read', 'payment:read', 'receivable:read']))
        options.push({
            type: 'finance',
            label: 'Finance and receivables',
            description: 'Issued invoices, verified receipts, and receivables aging.',
            farmScoped: false,
        });
    if (permissions.includes('expense:read'))
        options.push({
            type: 'expenses',
            label: 'Expenses',
            description: 'Posted farm costs, shared costs, and recorded payments.',
            farmScoped: false,
            ...(!permissions.includes('farm:access-all')
                ? { unavailableReason: 'Organization totals require access to all farms.' }
                : {}),
        });
    if (hasAll(permissions, ['delivery-directory:read', 'expense:read']))
        options.push({
            type: 'delivery',
            label: 'Delivery',
            description: 'Run/stop outcomes, on-time rate, scheduled-date trend, and run costs.',
            farmScoped: true,
        });
    return options;
}

export function canViewAnyReport(permissions: string[]): boolean {
    return reportOptions(permissions).length > 0;
}

function scalar(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : undefined;
}

export function selectedReport(
    search: DashboardSearch,
    options: ReportOption[],
): ReportType | null {
    const requested = scalar(search.report);
    if (requested !== undefined)
        return REPORT_TYPES.includes(requested as ReportType) &&
            options.some((option) => option.type === requested)
            ? (requested as ReportType)
            : null;
    return options.find((option) => !option.unavailableReason)?.type ?? null;
}

export function workspacePage(search: DashboardSearch) {
    const parsed = paginationQuerySchema.safeParse({
        page: scalar(search.page),
        pageSize: scalar(search.pageSize),
    });
    return parsed.success
        ? { success: true as const, ...parsed.data }
        : { success: false as const };
}

export function workspacePeriod(search: DashboardSearch, now = new Date()) {
    const report = scalar(search.report);
    if (report === 'inventory') return { success: true as const, period: null, asOfDate: null };
    if (report === 'flocks') {
        const rawDate = scalar(search.asOfDate) ?? jamaicaCalendarDate(now);
        const parsed = z.iso.date().safeParse(rawDate);
        return parsed.success
            ? { success: true as const, period: null, asOfDate: parsed.data }
            : { success: false as const };
    }
    const parsed = dashboardPeriod(search, now);
    return parsed.success
        ? {
              success: true as const,
              period: { fromDate: parsed.fromDate, toDate: parsed.toDate },
              asOfDate: null,
          }
        : { success: false as const };
}

export function periodReport(type: ReportType): boolean {
    return type === 'sales' || type === 'finance' || type === 'expenses' || type === 'delivery';
}

export function workspaceExportHref(input: {
    type: ReportType;
    organizationId: string;
    farmId: string | null;
    page: number;
    pageSize: number;
    period: { fromDate: string; toDate: string } | null;
    asOfDate: string | null;
}): string {
    const params = new URLSearchParams({
        organization: input.organizationId,
        page: String(input.page),
        pageSize: String(input.pageSize),
    });
    if (input.farmId) params.set('farm', input.farmId);
    if (input.period) {
        params.set('fromDate', input.period.fromDate);
        params.set('toDate', input.period.toDate);
    }
    if (input.asOfDate) params.set('asOfDate', input.asOfDate);
    return `/api/report-exports/${input.type}?${params}`;
}
