import { unstable_rethrow } from 'next/navigation';
import { ApplicationAccessDeniedError } from '@/lib/application/selection';
import { requireApplicationContext } from '@/lib/application/current-context';
import { AuthUnavailableError } from '@/lib/auth/errors';
import { ManagementApiError, managementApiDownload } from '@/lib/management/api';
import { reportOptions, type ReportType } from '@/lib/reporting/workspace';

const exportRoutes: Record<ReportType, { path: string; filename: string }> = {
    inventory: { path: 'inventory/export.csv', filename: 'inventory-performance-report.csv' },
    flocks: { path: 'flocks/export.csv', filename: 'flock-performance-report.csv' },
    sales: { path: 'sales/export.csv', filename: 'sales-performance-report.csv' },
    finance: { path: 'finance/export.csv', filename: 'finance-performance-report.csv' },
    expenses: { path: 'expenses/export.csv', filename: 'expense-performance-report.csv' },
    delivery: { path: 'delivery/export.csv', filename: 'delivery-performance-report.csv' },
};

function errorResponse(status: number, code: string, message: string) {
    return Response.json(
        { error: { code, message } },
        { status, headers: { 'Cache-Control': 'no-store' } },
    );
}

export async function GET(request: Request, { params }: { params: Promise<{ type: string }> }) {
    const { type: rawType } = await params;
    if (!Object.hasOwn(exportRoutes, rawType)) {
        return errorResponse(404, 'REPORT_NOT_FOUND', 'This report is unavailable.');
    }
    const type = rawType as ReportType;
    const url = new URL(request.url);
    let context;
    try {
        context = await requireApplicationContext({
            organization: url.searchParams.get('organization') ?? undefined,
            farm: url.searchParams.get('farm') ?? undefined,
        });
    } catch (error) {
        unstable_rethrow(error);
        if (error instanceof ApplicationAccessDeniedError) {
            return errorResponse(404, 'RESOURCE_NOT_FOUND', 'This report is unavailable.');
        }
        if (error instanceof AuthUnavailableError) {
            return errorResponse(
                503,
                'SERVICE_UNAVAILABLE',
                'Report data is temporarily unavailable.',
            );
        }
        throw error;
    }

    const current = context.current;
    const option =
        current && reportOptions(current.permissions).find((entry) => entry.type === type);
    if (!current || !option || option.unavailableReason) {
        return errorResponse(
            403,
            'FORBIDDEN',
            'This report is unavailable with your current access.',
        );
    }
    if (option.farmScoped && !context.farm) {
        return errorResponse(
            404,
            'RESOURCE_NOT_FOUND',
            'Choose an accessible farm to export this report.',
        );
    }

    const query = new URLSearchParams();
    for (const key of ['fromDate', 'toDate', 'page', 'pageSize'] as const) {
        const value = url.searchParams.get(key);
        if (value !== null) query.set(key, value);
    }
    const asOfDate = url.searchParams.get('asOfDate');
    if (type === 'flocks' && asOfDate !== null) {
        query.set('ageAndMaturityAsOfDate', asOfDate);
    } else if (asOfDate !== null) {
        query.set('asOfDate', asOfDate);
    }

    const base = option.farmScoped
        ? `organizations/${current.organization.id}/farms/${context.farm!.id}/reports`
        : `organizations/${current.organization.id}/reports`;
    const path = `${base}/${exportRoutes[type].path}${query.size ? `?${query}` : ''}`;
    try {
        const bytes = await managementApiDownload(path);
        const body = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(body).set(bytes);
        return new Response(body, {
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="${exportRoutes[type].filename}"`,
                'Content-Length': String(bytes.byteLength),
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
            },
        });
    } catch (error) {
        unstable_rethrow(error);
        if (error instanceof ManagementApiError) {
            return errorResponse(error.status ?? 503, error.code, error.message);
        }
        if (error instanceof AuthUnavailableError) {
            return errorResponse(
                503,
                'SERVICE_UNAVAILABLE',
                'Report data is temporarily unavailable.',
            );
        }
        throw error;
    }
}
