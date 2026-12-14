import type { Metadata } from 'next';
import { ManagementPage } from '@/components/management/page';
import { ReportWorkspace } from '@/components/reports/report-workspace';
import type { ApplicationSearch } from '@/lib/application/selection';
import { loadWorkspaceReport } from '@/lib/reporting/workspace-data';
import {
    reportOptions,
    selectedReport,
    workspacePage,
    workspacePeriod,
} from '@/lib/reporting/workspace';

export const metadata: Metadata = { title: 'Reporting workspace | Ancastle Farms' };

export default function ReportsPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/reports"
            title="Reporting workspace"
            loading={
                <main className="space-y-5 p-6" aria-busy="true">
                    <p role="status" className="text-sm text-muted-foreground">
                        Loading reporting workspace…
                    </p>
                    <div className="h-24 animate-pulse rounded-2xl bg-muted" />
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {Array.from({ length: 6 }, (_, index) => (
                            <div key={index} className="h-32 animate-pulse rounded-2xl bg-muted" />
                        ))}
                    </div>
                </main>
            }
            render={async (context, search) => {
                const current = context.current!;
                const options = reportOptions(current.permissions);
                const selected = selectedReport(search, options);
                const page = workspacePage(search);
                const filter = selected
                    ? workspacePeriod({ ...search, report: selected })
                    : { success: true as const, period: null, asOfDate: null };
                const filtersInvalid = !page.success || !filter.success;
                const pageNumber = page.success ? page.page : 1;
                const pageSize = page.success ? page.pageSize : 20;
                const result =
                    selected && !filtersInvalid
                        ? await loadWorkspaceReport({
                              type: selected,
                              organizationId: current.organization.id,
                              farmId: context.farm?.id ?? null,
                              permissions: current.permissions,
                              page: pageNumber,
                              pageSize,
                              period: filter.success ? filter.period : null,
                              asOfDate: filter.success ? filter.asOfDate : null,
                          })
                        : null;

                return (
                    <ReportWorkspace
                        options={options}
                        selected={selected}
                        result={result}
                        organizationId={current.organization.id}
                        farmId={context.farm?.id ?? null}
                        period={filter.success ? filter.period : null}
                        asOfDate={filter.success ? filter.asOfDate : null}
                        page={pageNumber}
                        pageSize={pageSize}
                        filtersInvalid={filtersInvalid}
                    />
                );
            }}
        />
    );
}
