import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type {
  DeliveryDriverListResponse,
  DeliveryDriverResponse,
  DeliveryVehicleListResponse,
  DeliveryVehicleResponse,
} from '@ancastle/types';
import {
  createDeliveryDriverSchema,
  createDeliveryVehicleSchema,
  deliveryDriverQuerySchema,
  deliveryVehicleQuerySchema,
  resourceIdSchema,
  updateDeliveryDriverSchema,
  updateDeliveryVehicleSchema,
  type CreateDeliveryDriverInputType,
  type CreateDeliveryVehicleInputType,
  type DeliveryDriverQueryType,
  type DeliveryVehicleQueryType,
  type UpdateDeliveryDriverInputType,
  type UpdateDeliveryVehicleInputType,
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
import { DeliveryDirectoryService } from './delivery-directory.service.js';

@Controller('organizations/:organizationId/delivery-drivers')
@UseGuards(AuthGuard, AuthorizationGuard)
@OrganizationParam()
export class DeliveryDriversController {
  constructor(private readonly directory: DeliveryDirectoryService) {}

  @Get()
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_READ)
  list(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(deliveryDriverQuerySchema))
    query: DeliveryDriverQueryType,
  ): Promise<DeliveryDriverListResponse> {
    return this.directory.listDrivers(context, query);
  }

  @Post()
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async create(
    @CurrentOrganization() context: OrganizationContext,
    @Body(new ZodValidationPipe(createDeliveryDriverSchema))
    input: CreateDeliveryDriverInputType,
  ): Promise<DeliveryDriverResponse> {
    return { data: await this.directory.createDriver(context, input) };
  }

  @Get(':userId')
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_READ)
  async get(
    @CurrentOrganization() context: OrganizationContext,
    @Param('userId', new ZodValidationPipe(resourceIdSchema)) userId: string,
  ): Promise<DeliveryDriverResponse> {
    return { data: await this.directory.getDriver(context, userId) };
  }

  @Patch(':userId')
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async update(
    @CurrentOrganization() context: OrganizationContext,
    @Param('userId', new ZodValidationPipe(resourceIdSchema)) userId: string,
    @Body(new ZodValidationPipe(updateDeliveryDriverSchema))
    input: UpdateDeliveryDriverInputType,
  ): Promise<DeliveryDriverResponse> {
    return { data: await this.directory.updateDriver(context, userId, input) };
  }
}

@Controller('organizations/:organizationId/delivery-vehicles')
@UseGuards(AuthGuard, AuthorizationGuard)
@OrganizationParam()
export class DeliveryVehiclesController {
  constructor(private readonly directory: DeliveryDirectoryService) {}

  @Get()
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_READ)
  list(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(deliveryVehicleQuerySchema))
    query: DeliveryVehicleQueryType,
  ): Promise<DeliveryVehicleListResponse> {
    return this.directory.listVehicles(context, query);
  }

  @Post()
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async create(
    @CurrentOrganization() context: OrganizationContext,
    @Body(new ZodValidationPipe(createDeliveryVehicleSchema))
    input: CreateDeliveryVehicleInputType,
  ): Promise<DeliveryVehicleResponse> {
    return { data: await this.directory.createVehicle(context, input) };
  }

  @Get(':vehicleId')
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_READ)
  async get(
    @CurrentOrganization() context: OrganizationContext,
    @Param('vehicleId', new ZodValidationPipe(resourceIdSchema)) id: string,
  ): Promise<DeliveryVehicleResponse> {
    return { data: await this.directory.getVehicle(context, id) };
  }

  @Patch(':vehicleId')
  @RequirePermissions(Permission.DELIVERY_DIRECTORY_MANAGE)
  async update(
    @CurrentOrganization() context: OrganizationContext,
    @Param('vehicleId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateDeliveryVehicleSchema))
    input: UpdateDeliveryVehicleInputType,
  ): Promise<DeliveryVehicleResponse> {
    return { data: await this.directory.updateVehicle(context, id, input) };
  }
}
