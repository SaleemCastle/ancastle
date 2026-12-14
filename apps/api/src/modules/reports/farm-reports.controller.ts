import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import type {
  FlockPerformanceReport,
  InventoryPerformanceReport,
  DeliveryPerformanceReport,
  ReportMetadata,
} from '@ancastle/types';
import {
  flockPerformanceReportQuerySchema,
  inventoryPerformanceReportQuerySchema,
  deliveryPerformanceReportQuerySchema,
  type FlockPerformanceReportQuery,
  type InventoryPerformanceReportQuery,
  type DeliveryPerformanceReportQuery,
} from '@ancastle/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthorizationGuard } from '../authorization/authorization.guard.js';
import { CurrentFarm } from '../authorization/current-farm.decorator.js';
import { CurrentOrganization } from '../authorization/current-organization.decorator.js';
import { FarmAccessGuard } from '../authorization/farm-access.guard.js';
import type { FarmContext } from '../authorization/farm-context.js';
import { FarmParam } from '../authorization/farm-param.decorator.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { Permission } from '../authorization/permissions.js';
import {
  OrganizationParam,
  RequirePermissions,
} from '../authorization/require-permissions.decorator.js';
import { FarmReportsService } from './farm-reports.service.js';
import { reportToCsv } from './report-csv-export.js';

@Controller('organizations/:organizationId/farms/:farmId/reports')
@UseGuards(AuthGuard, AuthorizationGuard, FarmAccessGuard)
@OrganizationParam()
@FarmParam()
export class FarmReportsController {
  constructor(private readonly reports: FarmReportsService) {}

  @Get('inventory')
  @RequirePermissions(Permission.INVENTORY_READ)
  async inventory(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Query(new ZodValidationPipe(inventoryPerformanceReportQuerySchema))
    query: InventoryPerformanceReportQuery,
  ): Promise<{
    data: { report: InventoryPerformanceReport; metadata: ReportMetadata };
  }> {
    return {
      data: await this.reports.inventory(
        context,
        farm.farmId,
        query.page,
        query.pageSize,
      ),
    };
  }

  @Get('inventory/export.csv')
  @RequirePermissions(Permission.INVENTORY_READ)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="inventory-performance-report.csv"',
  )
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async inventoryCsv(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Query(new ZodValidationPipe(inventoryPerformanceReportQuerySchema))
    query: InventoryPerformanceReportQuery,
  ): Promise<string> {
    const result = await this.reports.inventory(
      context,
      farm.farmId,
      query.page,
      query.pageSize,
    );
    return reportToCsv('inventory', result.report, result.metadata);
  }

  @Get('flocks')
  @RequirePermissions(Permission.FLOCK_READ)
  async flocks(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Query(new ZodValidationPipe(flockPerformanceReportQuerySchema))
    query: FlockPerformanceReportQuery,
  ): Promise<{
    data: { report: FlockPerformanceReport; metadata: ReportMetadata };
  }> {
    return {
      data: {
        ...(await this.reports.flockPerformance(context, farm.farmId, query)),
      },
    };
  }

  @Get('flocks/export.csv')
  @RequirePermissions(Permission.FLOCK_READ)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="flock-performance-report.csv"',
  )
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async flocksCsv(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Query(new ZodValidationPipe(flockPerformanceReportQuerySchema))
    query: FlockPerformanceReportQuery,
  ): Promise<string> {
    const result = await this.reports.flockPerformance(
      context,
      farm.farmId,
      query,
    );
    return reportToCsv('flocks', result.report, result.metadata);
  }

  @Get('delivery')
  @RequirePermissions(
    Permission.DELIVERY_DIRECTORY_READ,
    Permission.EXPENSE_READ,
  )
  async delivery(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Query(new ZodValidationPipe(deliveryPerformanceReportQuerySchema))
    query: DeliveryPerformanceReportQuery,
  ): Promise<{
    data: { report: DeliveryPerformanceReport; metadata: ReportMetadata };
  }> {
    return {
      data: await this.reports.deliveryPerformance(context, farm.farmId, query),
    };
  }

  @Get('delivery/export.csv')
  @RequirePermissions(
    Permission.DELIVERY_DIRECTORY_READ,
    Permission.EXPENSE_READ,
  )
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="delivery-performance-report.csv"',
  )
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async deliveryCsv(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Query(new ZodValidationPipe(deliveryPerformanceReportQuerySchema))
    query: DeliveryPerformanceReportQuery,
  ): Promise<string> {
    const result = await this.reports.deliveryPerformance(
      context,
      farm.farmId,
      query,
    );
    return reportToCsv('delivery', result.report, result.metadata);
  }
}
