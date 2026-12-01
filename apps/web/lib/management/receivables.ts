import type {
    ReceivableAging,
    ReceivableAgingBucket,
    ReceivableInvoiceStatus,
} from '@ancastle/types';
import {
    receivableCustomerQuerySchema,
    receivableInvoiceQuerySchema,
    statementQuerySchema,
} from '@ancastle/validation';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';

export const receivablesPath = '/app/receivables';

export const agingBuckets = {
    CURRENT: { label: 'Current', field: 'current' },
    '1_TO_30': { label: '1-30 days overdue', field: 'days1To30' },
    '31_TO_60': { label: '31-60 days overdue', field: 'days31To60' },
    '61_TO_90': { label: '61-90 days overdue', field: 'days61To90' },
    OVER_90: { label: '91+ days overdue', field: 'over90' },
} satisfies Record<ReceivableAgingBucket, { label: string; field: keyof ReceivableAging }>;

export const settlementLabels = {
    UNPAID: 'Unpaid',
    PARTIALLY_PAID: 'Partially settled',
    PAID: 'Settled',
} satisfies Record<ReceivableInvoiceStatus, string>;

export const statementLabels = {
    INVOICE: 'Invoice issued',
    PAYMENT_ALLOCATION: 'Payment allocation',
    ALLOCATION_REVERSAL: 'Allocation reversal',
} as const;

const jamaicaCalendar = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Jamaica',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export function jamaicaBusinessDate(now = new Date()) {
    const parts = jamaicaCalendar.formatToParts(now);
    const value = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value;
    return `${value('year')}-${value('month')}-${value('day')}`;
}

export function customerOverdue(aging: ReceivableAging) {
    const cents = [aging.days1To30, aging.days31To60, aging.days61To90, aging.over90].reduce(
        (total, value) => total + BigInt(value.replace('.', '')),
        BigInt(0),
    );
    const digits = cents.toString().padStart(3, '0');
    return digits.slice(0, -2) + '.' + digits.slice(-2);
}

export function readDashboardQuery(search: ApplicationSearch, today = jamaicaBusinessDate()) {
    return receivableCustomerQuerySchema.safeParse({
        page: search.page,
        pageSize: search.pageSize,
        search:
            typeof search.search === 'string' ? search.search.trim() || undefined : search.search,
        asOfDate: search.asOfDate ?? today,
        outstandingOnly: search.outstandingOnly === 'true' ? 'true' : undefined,
    });
}

export function readCustomerReceivablesQuery(
    search: ApplicationSearch,
    today = jamaicaBusinessDate(),
) {
    return receivableInvoiceQuerySchema.safeParse({
        page: search.page,
        pageSize: search.pageSize,
        asOfDate: search.asOfDate ?? today,
        agingBucket: search.agingBucket === '' ? undefined : search.agingBucket,
        overdue: search.overdue === '' ? undefined : search.overdue,
        status: search.status ?? 'UNPAID',
        sortBy: 'dueAt',
        sortDirection: 'asc',
    });
}

export function readStatementQuery(search: ApplicationSearch, today = jamaicaBusinessDate()) {
    return statementQuerySchema.safeParse({
        page: search.page,
        pageSize: search.pageSize,
        from: search.from ?? today.slice(0, 7) + '-01',
        to: search.to ?? today,
        asOf: search.asOf === '' ? undefined : search.asOf,
    });
}

type QueryValue = string | number | boolean | undefined;

export function financeQuery(filters: Record<string, QueryValue>) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined) query.set(key, String(value));
    }
    return query;
}

export function financeHref(
    path: string,
    organization: string,
    filters: Record<string, QueryValue> = {},
) {
    const query = financeQuery(filters);
    const href = applicationHref(path, organization);
    return query.size ? href + '&' + query : href;
}
