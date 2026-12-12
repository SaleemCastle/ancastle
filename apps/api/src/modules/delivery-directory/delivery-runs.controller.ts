import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  assignDeliveryRunSchema,
  createDeliveryRunSchema,
  deliveryCancelSchema,
  deliveryEventQuerySchema,
  deliveryExpectedVersionQuerySchema,
  deliveryOutcomeSchema,
  deliveryRunStateSchema,
  deliveryRunQuerySchema,
  linkDeliveryRunExpenseSchema,
  rescheduleDeliveryRunSchema,
  resourceIdSchema,
  type AssignDeliveryRunInputType,
  type CreateDeliveryRunInputType,
  type DeliveryRunQuery,
  type DeliveryEventQuery,
  type DeliveryOutcomeInputType,
  type DeliveryRunStateInputType,
  type RescheduleDeliveryRunInputType,
  type DeliveryTransitionInputType,
  type LinkDeliveryRunExpenseInputType,
} from '@ancastle/validation';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthorizationGuard } from '../authorization/authorization.guard.js';
import { CurrentFarm } from '../authorization/current-farm.decorator.js';
import { CurrentOrganization } from '../authorization/current-organization.decorator.js';
import type { FarmContext } from '../authorization/farm-context.js';
import { FarmAccessGuard } from '../authorization/farm-access.guard.js';
import { FarmParam } from '../authorization/farm-param.decorator.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { Permission } from '../authorization/permissions.js';
import {
  OrganizationParam,
  RequirePermissions,
} from '../authorization/require-permissions.decorator.js';
import { DeliveryRunsService } from './delivery-runs.service.js';

@Controller('organizations/:organizationId/farms/:farmId/delivery-runs')
@UseGuards(AuthGuard, AuthorizationGuard, FarmAccessGuard)
@OrganizationParam()
@FarmParam()
export class DeliveryRunsController {
  constructor(private readonly runs: DeliveryRunsService) {}

  @Get()
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_READ)
  list(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Query(new ZodValidationPipe(deliveryRunQuerySchema))
    query: DeliveryRunQuery,
  ) {
    if (query.farmId && query.farmId !== farm.farmId)
      throw new BusinessException(
        'FORBIDDEN',
        'You do not have permission to perform this action',
        403,
      );
    return this.runs.list(context, farm.farmId, query);
  }

  @Post()
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async create(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(createDeliveryRunSchema))
    input: CreateDeliveryRunInputType,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.runs.create(context, farm.farmId, key, input);
    response.status(result.status);
    return { data: result.data };
  }

  @Get(':runId')
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_READ)
  async get(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
  ) {
    return { data: await this.runs.get(context, farm.farmId, id) };
  }

  @Get(':runId/events')
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_READ)
  async listEvents(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Query(new ZodValidationPipe(deliveryEventQuerySchema))
    query: DeliveryEventQuery,
  ) {
    return this.runs.listEvents(context, farm.farmId, id, query);
  }

  @Get(':runId/expenses')
  @RequirePermissions(
    Permission.DELIVERY_DIRECTORY_READ,
    Permission.EXPENSE_READ,
  )
  async listRunExpenses(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
  ) {
    return { data: await this.runs.listRunExpenses(context, farm.farmId, id) };
  }

  @Post(':runId/expenses')
  @HttpCode(200)
  @RequirePermissions(
    Permission.DELIVERY_DIRECTORY_MANAGE,
    Permission.EXPENSE_MANAGE,
  )
  async linkRunExpense(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(linkDeliveryRunExpenseSchema))
    input: LinkDeliveryRunExpenseInputType,
  ) {
    return {
      data: await this.runs.linkRunExpense(context, farm.farmId, id, input),
    };
  }

  @Post(':runId/ready')
  @HttpCode(200)
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async ready(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(deliveryRunStateSchema))
    input: DeliveryRunStateInputType,
  ) {
    return {
      data: await this.runs.ready(context, farm.farmId, id, key, input),
    };
  }

  @Post(':runId/dispatch')
  @HttpCode(200)
  @RequirePermissions(Permission.DELIVERY_EXECUTE)
  async dispatch(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(deliveryRunStateSchema))
    input: DeliveryRunStateInputType,
  ) {
    return {
      data: await this.runs.dispatch(context, farm.farmId, id, key, input),
    };
  }

  @Post(':runId/stops/:stopId/outcome')
  @HttpCode(200)
  @RequirePermissions(Permission.DELIVERY_EXECUTE)
  async outcome(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) runId: string,
    @Param('stopId', new ZodValidationPipe(resourceIdSchema)) stopId: string,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(deliveryOutcomeSchema))
    input: DeliveryOutcomeInputType,
  ) {
    return {
      data: await this.runs.outcome(
        context,
        farm.farmId,
        runId,
        stopId,
        key,
        input,
      ),
    };
  }

  @Put(':runId/assignment')
  @HttpCode(200)
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async assign(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(assignDeliveryRunSchema))
    input: AssignDeliveryRunInputType,
  ) {
    const result = await this.runs.assign(context, farm.farmId, id, key, input);
    return { data: result.data };
  }

  @Delete(':runId/assignment')
  @HttpCode(200)
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async unassign(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Headers('idempotency-key') key: string,
    @Query(new ZodValidationPipe(deliveryExpectedVersionQuerySchema))
    query: { expectedVersion: number },
  ) {
    const result = await this.runs.unassign(
      context,
      farm.farmId,
      id,
      key,
      query.expectedVersion,
    );
    return { data: result.data };
  }

  @Post(':runId/reschedule')
  @HttpCode(200)
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async reschedule(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(rescheduleDeliveryRunSchema))
    input: RescheduleDeliveryRunInputType,
  ) {
    const result = await this.runs.reschedule(
      context,
      farm.farmId,
      id,
      key,
      input,
    );
    return { data: result.data };
  }

  @Post(':runId/cancel')
  @HttpCode(200)
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async cancel(
    @CurrentOrganization() context: OrganizationContext,
    @CurrentFarm() farm: FarmContext,
    @Param('runId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(deliveryCancelSchema))
    input: Extract<DeliveryTransitionInputType, { action: 'CANCEL' }>,
  ) {
    const result = await this.runs.cancel(context, farm.farmId, id, key, input);
    return { data: result.data };
  }
}
