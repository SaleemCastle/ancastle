import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import type {
  FinancePerformanceReport,
  ExpensePerformanceReport,
  ReportMetadata,
  SalesPerformanceReport,
} from '@ancastle/types';
import {
  financePerformanceReportQuerySchema,
  salesPerformanceReportQuerySchema,
  type FinancePerformanceReportQuery,
  type SalesPerformanceReportQuery,
} from '@ancastle/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthorizationGuard } from '../authorization/authorization.guard.js';
import { CurrentOrganization } from '../authorization/current-organization.decorator.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { Permission } from '../authorization/permissions.js';
import {
  OrganizationParam,
  RequirePermissions,
} from '../authorization/require-permissions.decorator.js';
import { FarmReportsService } from './farm-reports.service.js';
import { reportToCsv } from './report-csv-export.js';

@Controller('organizations/:organizationId/reports')
@UseGuards(AuthGuard, AuthorizationGuard)
@OrganizationParam()
export class OrganizationReportsController {
  constructor(private readonly reports: FarmReportsService) {}

  @Get('sales')
  @RequirePermissions(Permission.ORDER_READ, Permission.FULFILMENT_READ)
  async sales(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(salesPerformanceReportQuerySchema))
    query: SalesPerformanceReportQuery,
  ): Promise<{
    data: { report: SalesPerformanceReport; metadata: ReportMetadata };
  }> {
    return { data: await this.reports.salesPerformance(context, query) };
  }

  @Get('sales/export.csv')
  @RequirePermissions(Permission.ORDER_READ, Permission.FULFILMENT_READ)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="sales-performance-report.csv"',
  )
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async salesCsv(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(salesPerformanceReportQuerySchema))
    query: SalesPerformanceReportQuery,
  ): Promise<string> {
    const result = await this.reports.salesPerformance(context, query);
    return reportToCsv('sales', result.report, result.metadata);
  }

  @Get('finance')
  @RequirePermissions(
    Permission.INVOICE_READ,
    Permission.PAYMENT_READ,
    Permission.RECEIVABLE_READ,
  )
  async finance(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(financePerformanceReportQuerySchema))
    query: FinancePerformanceReportQuery,
  ): Promise<{
    data: { report: FinancePerformanceReport; metadata: ReportMetadata };
  }> {
    return { data: await this.reports.financePerformance(context, query) };
  }

  @Get('finance/export.csv')
  @RequirePermissions(
    Permission.INVOICE_READ,
    Permission.PAYMENT_READ,
    Permission.RECEIVABLE_READ,
  )
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="finance-performance-report.csv"',
  )
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async financeCsv(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(financePerformanceReportQuerySchema))
    query: FinancePerformanceReportQuery,
  ): Promise<string> {
    const result = await this.reports.financePerformance(context, query);
    return reportToCsv('finance', result.report, result.metadata);
  }

  @Get('expenses')
  @RequirePermissions(Permission.EXPENSE_READ, Permission.FARM_ACCESS_ALL)
  async expenses(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(financePerformanceReportQuerySchema))
    query: FinancePerformanceReportQuery,
  ): Promise<{
    data: { report: ExpensePerformanceReport; metadata: ReportMetadata };
  }> {
    return { data: await this.reports.expensePerformance(context, query) };
  }

  @Get('expenses/export.csv')
  @RequirePermissions(Permission.EXPENSE_READ, Permission.FARM_ACCESS_ALL)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="expense-performance-report.csv"',
  )
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async expensesCsv(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(financePerformanceReportQuerySchema))
    query: FinancePerformanceReportQuery,
  ): Promise<string> {
    const result = await this.reports.expensePerformance(context, query);
    return reportToCsv('expenses', result.report, result.metadata);
  }
}
