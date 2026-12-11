import { Injectable } from '@nestjs/common';
import type {
  DeliveryDriver as DeliveryDriverDto,
  DeliveryDriverListResponse,
  DeliveryVehicle as DeliveryVehicleDto,
  DeliveryVehicleListResponse,
} from '@ancastle/types';
import type {
  CreateDeliveryDriverInputType,
  CreateDeliveryVehicleInputType,
  DeliveryDriverQueryType,
  DeliveryVehicleQueryType,
  UpdateDeliveryDriverInputType,
  UpdateDeliveryVehicleInputType,
} from '@ancastle/validation';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { PrismaService } from '../../database/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { Permission } from '../authorization/permissions.js';

const driverSelect = {
  organizationId: true,
  userId: true,
  isAvailable: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  membership: {
    select: {
      displayName: true,
      isActive: true,
      user: { select: { isActive: true } },
    },
  },
} satisfies Prisma.DeliveryDriverSelect;

type DriverRecord = Prisma.DeliveryDriverGetPayload<{
  select: typeof driverSelect;
}>;

const vehicleSelect = {
  id: true,
  organizationId: true,
  registrationCode: true,
  make: true,
  model: true,
  capacity: true,
  capacityUnit: true,
  isAvailable: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DeliveryVehicleSelect;

type VehicleRecord = Prisma.DeliveryVehicleGetPayload<{
  select: typeof vehicleSelect;
}>;

function projectDriver(record: DriverRecord): DeliveryDriverDto {
  return {
    userId: record.userId,
    displayName: record.membership.displayName,
    isAvailable: record.isAvailable,
    isActive: record.isActive,
    membershipActive:
      record.membership.isActive && record.membership.user.isActive,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function projectVehicle(record: VehicleRecord): DeliveryVehicleDto {
  return {
    id: record.id,
    registrationCode: record.registrationCode,
    make: record.make,
    model: record.model,
    capacity:
      record.capacity === null || record.capacityUnit === null
        ? null
        : { quantity: record.capacity.toString(), unit: record.capacityUnit },
    isAvailable: record.isAvailable,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

@Injectable()
export class DeliveryDirectoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async listDrivers(
    context: OrganizationContext,
    query: DeliveryDriverQueryType,
  ): Promise<DeliveryDriverListResponse> {
    this.require(context, Permission.DELIVERY_DIRECTORY_READ);
    const where: Prisma.DeliveryDriverWhereInput = {
      organizationId: context.organizationId,
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.isAvailable === undefined
        ? {}
        : { isAvailable: query.isAvailable }),
      ...(query.search
        ? {
            membership: {
              displayName: { contains: query.search, mode: 'insensitive' },
            },
          }
        : {}),
    };
    const [records, totalItems] = await this.prisma.$transaction(
      [
        this.prisma.deliveryDriver.findMany({
          where,
          select: driverSelect,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          orderBy: [{ membership: { displayName: 'asc' } }, { userId: 'asc' }],
        }),
        this.prisma.deliveryDriver.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      data: records.map(projectDriver),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / query.pageSize),
      },
    };
  }

  async getDriver(context: OrganizationContext, userId: string) {
    this.require(context, Permission.DELIVERY_DIRECTORY_READ);
    const record = await this.prisma.deliveryDriver.findUnique({
      where: {
        organizationId_userId: {
          organizationId: context.organizationId,
          userId,
        },
      },
      select: driverSelect,
    });
    if (!record) throw this.driverNotFound();
    return projectDriver(record);
  }

  async createDriver(
    context: OrganizationContext,
    input: CreateDeliveryDriverInputType,
  ) {
    this.require(context, Permission.DELIVERY_DIRECTORY_MANAGE);
    const membership = await this.prisma.organizationMembership.findFirst({
      where: {
        organizationId: context.organizationId,
        userId: input.userId,
        isActive: true,
        user: { isActive: true },
      },
      select: { userId: true },
    });
    if (!membership) throw this.driverNotFound();
    try {
      const record = await this.prisma.deliveryDriver.create({
        data: {
          organizationId: context.organizationId,
          userId: membership.userId,
        },
        select: driverSelect,
      });
      return projectDriver(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BusinessException(
          'DELIVERY_DRIVER_EXISTS',
          'Driver is already in this directory',
          409,
        );
      }
      throw error;
    }
  }

  async updateDriver(
    context: OrganizationContext,
    userId: string,
    input: UpdateDeliveryDriverInputType,
  ) {
    this.require(context, Permission.DELIVERY_DIRECTORY_MANAGE);
    if (input.isActive === true) {
      const active = await this.prisma.organizationMembership.findFirst({
        where: {
          organizationId: context.organizationId,
          userId,
          isActive: true,
          user: { isActive: true },
        },
        select: { userId: true },
      });
      if (!active) throw this.driverNotFound();
    }
    let record: DriverRecord | undefined;
    try {
      [record] = await this.prisma.deliveryDriver.updateManyAndReturn({
        where: { organizationId: context.organizationId, userId },
        data: {
          ...input,
          ...(input.isActive === false ? { isAvailable: false } : {}),
        },
        select: driverSelect,
      });
    } catch (error) {
      this.throwResourceConflict(error);
    }
    if (!record) throw this.driverNotFound();
    return projectDriver(record);
  }

  async listVehicles(
    context: OrganizationContext,
    query: DeliveryVehicleQueryType,
  ): Promise<DeliveryVehicleListResponse> {
    this.require(context, Permission.DELIVERY_DIRECTORY_READ);
    const where: Prisma.DeliveryVehicleWhereInput = {
      organizationId: context.organizationId,
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.isAvailable === undefined
        ? {}
        : { isAvailable: query.isAvailable }),
      ...(query.search
        ? {
            OR: [
              {
                registrationCode: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
              { make: { contains: query.search, mode: 'insensitive' } },
              { model: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [records, totalItems] = await this.prisma.$transaction(
      [
        this.prisma.deliveryVehicle.findMany({
          where,
          select: vehicleSelect,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          orderBy: [{ registrationCode: 'asc' }, { id: 'asc' }],
        }),
        this.prisma.deliveryVehicle.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      data: records.map(projectVehicle),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / query.pageSize),
      },
    };
  }

  async getVehicle(context: OrganizationContext, id: string) {
    this.require(context, Permission.DELIVERY_DIRECTORY_READ);
    const record = await this.prisma.deliveryVehicle.findFirst({
      where: { id, organizationId: context.organizationId },
      select: vehicleSelect,
    });
    if (!record) throw this.vehicleNotFound();
    return projectVehicle(record);
  }

  async createVehicle(
    context: OrganizationContext,
    input: CreateDeliveryVehicleInputType,
  ) {
    this.require(context, Permission.DELIVERY_DIRECTORY_MANAGE);
    try {
      const record = await this.prisma.deliveryVehicle.create({
        data: {
          organizationId: context.organizationId,
          registrationCode: input.registrationCode,
          make: input.make ?? null,
          model: input.model ?? null,
          capacity: input.capacity
            ? new Prisma.Decimal(input.capacity.quantity)
            : null,
          capacityUnit: input.capacity?.unit ?? null,
        },
        select: vehicleSelect,
      });
      return projectVehicle(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BusinessException(
          'DELIVERY_VEHICLE_EXISTS',
          'Vehicle is already in this organization',
          409,
        );
      }
      throw error;
    }
  }

  async updateVehicle(
    context: OrganizationContext,
    id: string,
    input: UpdateDeliveryVehicleInputType,
  ) {
    this.require(context, Permission.DELIVERY_DIRECTORY_MANAGE);
    const { capacity, ...fields } = input;
    let record: VehicleRecord | undefined;
    try {
      [record] = await this.prisma.deliveryVehicle.updateManyAndReturn({
        where: { id, organizationId: context.organizationId },
        data: {
          ...fields,
          ...(input.isActive === false ? { isAvailable: false } : {}),
          ...(capacity === undefined
            ? {}
            : {
                capacity: capacity
                  ? new Prisma.Decimal(capacity.quantity)
                  : null,
                capacityUnit: capacity?.unit ?? null,
              }),
        },
        select: vehicleSelect,
      });
    } catch (error) {
      this.throwResourceConflict(error);
    }
    if (!record) throw this.vehicleNotFound();
    return projectVehicle(record);
  }

  private require(context: OrganizationContext, permission: Permission) {
    if (!this.authorization.hasPermission(context.role, permission)) {
      throw new BusinessException(
        'FORBIDDEN',
        'You do not have permission to perform this action',
        403,
      );
    }
  }

  private driverNotFound() {
    return new BusinessException(
      'DELIVERY_DRIVER_NOT_FOUND',
      'Driver was not found',
      404,
    );
  }

  private vehicleNotFound() {
    return new BusinessException(
      'DELIVERY_VEHICLE_NOT_FOUND',
      'Vehicle was not found',
      404,
    );
  }

  private throwResourceConflict(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2004'].includes(error.code)
    ) {
      throw new BusinessException(
        'DELIVERY_RESOURCE_CONFLICT',
        'Directory change conflicts with an existing registration or active delivery run',
        409,
      );
    }
    throw error;
  }
}
