import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  DeliveryEvent as DeliveryEventDto,
  DeliveryEventListResponse,
  DeliveryRun as DeliveryRunDto,
  DeliveryRunListResponse,
} from '@ancastle/types';
import {
  assignDeliveryRunSchema,
  createDeliveryRunSchema,
  deliveryRequestHeadersSchema,
  deliveryEventQuerySchema,
  deliveryRunQuerySchema,
  deliveryRunSchema,
  rescheduleDeliveryRunSchema,
  resourceIdSchema,
  type AssignDeliveryRunInputType,
  type CreateDeliveryRunInputType,
  type DeliveryRunQuery,
  type DeliveryEventQuery,
  type RescheduleDeliveryRunInputType,
  type DeliveryTransitionInputType,
} from '@ancastle/validation';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  DeliveryCommandOperation,
  DeliveryEventAction,
  DeliveryStatus,
  Prisma,
} from '../../generated/prisma/client.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { FarmAccessService } from '../authorization/farm-access.service.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { Permission } from '../authorization/permissions.js';

const includeRun = {
  stops: {
    include: {
      lines: {
        include: { references: { orderBy: { createdAt: 'asc' as const } } },
        orderBy: { id: 'asc' as const },
      },
    },
    orderBy: { stopNumber: 'asc' as const },
  },
} satisfies Prisma.DeliveryRunInclude;
type RunRecord = Prisma.DeliveryRunGetPayload<{ include: typeof includeRun }>;
const Decimal = Prisma.Decimal.clone({ precision: 40 });
const fail = (code: string, message: string, status = 409) =>
  new BusinessException(code, message, status);
const forbidden = () =>
  fail('FORBIDDEN', 'You do not have permission to perform this action', 403);
const missing = () =>
  fail('DELIVERY_RUN_NOT_FOUND', 'Delivery run was not found', 404);
const hash = (operation: string, input: unknown) =>
  createHash('sha256')
    .update(
      `m8-delivery:${operation.toLowerCase()}:v1\0${JSON.stringify(input)}`,
    )
    .digest('hex');
const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
const localDate = (value: Date) => value.toISOString().slice(0, 10);
const canonicalId = (value: string) => value.toLowerCase();

function project(record: RunRecord): DeliveryRunDto {
  return deliveryRunSchema.parse({
    id: record.id,
    farmId: record.farmId,
    scheduledDate: localDate(record.scheduledDate),
    status: record.status,
    assignedDriverId: record.assignedDriverUserId,
    assignedVehicleId: record.assignedVehicleId,
    version: record.version,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    stops: record.stops.map((stop) => ({
      id: stop.id,
      orderId: stop.orderId,
      method: stop.method,
      status: stop.status,
      scheduledTime: stop.scheduledTime,
      deliveryAddress: stop.deliveryAddress,
      deliveryInstructions: stop.deliveryInstructions,
      lines: stop.lines.map((line) => ({
        orderLineId: line.orderLineId,
        plannedQuantity: line.plannedQuantity.toString(),
        deliveredQuantity: line.deliveredQuantity.toString(),
        unit: line.unit,
        fulfilmentLineIds: line.references.map(
          (reference) => reference.fulfilmentLineId,
        ),
      })),
    })),
  });
}

@Injectable()
export class DeliveryRunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly farms: FarmAccessService,
    private readonly authorization: AuthorizationService,
  ) {}

  async list(
    context: OrganizationContext,
    farmId: string,
    query: DeliveryRunQuery,
  ): Promise<DeliveryRunListResponse> {
    this.validateQuery(query);
    const result = await this.prisma.$transaction(
      async (tx) => {
        await this.authorize(
          tx,
          context,
          farmId,
          Permission.DELIVERY_DIRECTORY_READ,
        );
        const where: Prisma.DeliveryRunWhereInput = {
          organizationId: context.organizationId,
          farmId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.driverId ? { assignedDriverUserId: query.driverId } : {}),
          ...(query.scheduledDateFrom || query.scheduledDateTo
            ? {
                scheduledDate: {
                  ...(query.scheduledDateFrom
                    ? { gte: date(query.scheduledDateFrom) }
                    : {}),
                  ...(query.scheduledDateTo
                    ? { lte: date(query.scheduledDateTo) }
                    : {}),
                },
              }
            : {}),
          ...(query.method
            ? { stops: { some: { method: query.method } } }
            : {}),
        };
        const [runs, totalItems] = await Promise.all([
          tx.deliveryRun.findMany({
            where,
            include: includeRun,
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            orderBy: [{ scheduledDate: 'asc' }, { id: 'asc' }],
          }),
          tx.deliveryRun.count({ where }),
        ]);
        return { runs, totalItems };
      },
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      data: result.runs.map(project),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems: result.totalItems,
        totalPages: Math.ceil(result.totalItems / query.pageSize),
      },
    };
  }

  async get(
    context: OrganizationContext,
    farmId: string,
    id: string,
  ): Promise<DeliveryRunDto> {
    return this.prisma.$transaction(
      async (tx) => {
        await this.authorize(
          tx,
          context,
          farmId,
          Permission.DELIVERY_DIRECTORY_READ,
        );
        const run = await tx.deliveryRun.findFirst({
          where: { id, organizationId: context.organizationId, farmId },
          include: includeRun,
        });
        if (!run) throw missing();
        return project(run);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async listEvents(
    context: OrganizationContext,
    farmId: string,
    runId: string,
    query: DeliveryEventQuery,
  ): Promise<DeliveryEventListResponse> {
    this.validateEventQuery(query);
    return this.prisma.$transaction(
      async (tx) => {
        await this.authorize(
          tx,
          context,
          farmId,
          Permission.DELIVERY_DIRECTORY_READ,
        );
        const run = await tx.deliveryRun.findFirst({
          where: { id: runId, organizationId: context.organizationId, farmId },
          select: { id: true },
        });
        if (!run) throw missing();
        const where: Prisma.DeliveryEventWhereInput = {
          organizationId: context.organizationId,
          farmId,
          deliveryRunId: runId,
        };
        const [events, totalItems] = await Promise.all([
          tx.deliveryEvent.findMany({
            where,
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          }),
          tx.deliveryEvent.count({ where }),
        ]);
        return {
          data: events.map((event): DeliveryEventDto => ({
            id: event.id,
            runId: event.deliveryRunId,
            stopId: event.deliveryStopId,
            action: event.action,
            fromStatus: event.fromStatus,
            toStatus: event.toStatus,
            actorUserId: event.actorUserId,
            reason: event.reason,
            createdAt: event.createdAt.toISOString(),
          })),
          meta: {
            page: query.page,
            pageSize: query.pageSize,
            totalItems,
            totalPages: Math.ceil(totalItems / query.pageSize),
          },
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async create(
    context: OrganizationContext,
    farmId: string,
    key: string,
    raw: CreateDeliveryRunInputType,
  ) {
    const parsed = new ZodValidationPipe(createDeliveryRunSchema).transform(
      raw,
    );
    const canonicalFarmId = new ZodValidationPipe(resourceIdSchema)
      .transform(farmId)
      .toLowerCase();
    key = this.key(key);
    if (canonicalId(parsed.farmId) !== canonicalFarmId) throw forbidden();
    const input: CreateDeliveryRunInputType = {
      ...parsed,
      farmId: canonicalFarmId,
      stops: parsed.stops.map((stop) => ({
        ...stop,
        orderId: canonicalId(stop.orderId),
        lines: stop.lines.map((line) => ({
          ...line,
          orderLineId: canonicalId(line.orderLineId),
        })),
      })),
    };
    const requestHash = hash('CREATE_RUN', input);
    return this.prisma
      .$transaction(
        async (tx) => {
          await this.authorize(
            tx,
            context,
            canonicalFarmId,
            Permission.DELIVERY_DIRECTORY_MANAGE,
          );
          await this.lockCommand(tx, context, key);
          const replay = await this.replay(
            tx,
            context,
            canonicalFarmId,
            key,
            requestHash,
            DeliveryCommandOperation.CREATE_RUN,
          );
          if (replay)
            return { status: replay.status, data: project(replay.run) };
          const orderIds = input.stops
            .map((stop) => stop.orderId.toLowerCase())
            .sort();
          for (const orderId of orderIds) {
            await tx.$queryRaw(
              Prisma.sql`SELECT id FROM orders WHERE "organizationId" = ${context.organizationId}::uuid AND id = ${orderId}::uuid FOR UPDATE`,
            );
          }
          const orders = await tx.order.findMany({
            where: {
              organizationId: context.organizationId,
              id: { in: orderIds },
            },
            include: { lines: true, customer: { select: { isActive: true } } },
          });
          if (orders.length !== orderIds.length)
            throw fail(
              'ORDER_NOT_FOUND',
              'One or more orders were not found',
              404,
            );
          if (
            orders.some(
              (order) =>
                order.commercialState !== 'CONFIRMED' ||
                !order.customer.isActive,
            )
          )
            throw fail(
              'ORDER_STATE_CONFLICT',
              'Only confirmed orders with active customers can be scheduled',
            );
          const requestedLineIds = [
            ...new Set(
              input.stops.flatMap((stop) =>
                stop.lines.map((line) => line.orderLineId.toLowerCase()),
              ),
            ),
          ];
          const fulfilled = await tx.fulfilmentLine.findMany({
            where: {
              organizationId: context.organizationId,
              orderId: { in: orderIds },
              orderLineId: { in: requestedLineIds },
            },
            include: { fulfilment: { select: { kind: true } } },
          });
          const fulfilledByLine = new Map<string, Prisma.Decimal>();
          for (const line of fulfilled) {
            const signed =
              line.fulfilment.kind === 'POSTING'
                ? line.quantity
                : line.quantity.negated();
            fulfilledByLine.set(
              line.orderLineId,
              (fulfilledByLine.get(line.orderLineId) ?? new Decimal(0)).plus(
                signed,
              ),
            );
          }
          for (const order of orders) {
            for (const stop of input.stops.filter(
              (item) => item.orderId.toLowerCase() === order.id.toLowerCase(),
            )) {
              for (const requested of stop.lines) {
                const line = order.lines.find(
                  (item) =>
                    item.id.toLowerCase() ===
                      requested.orderLineId.toLowerCase() && !item.isRemoved,
                );
                const quantity = new Decimal(requested.quantity);
                if (
                  !line ||
                  line.unit !== requested.unit ||
                  (line.unit === 'EACH' && !quantity.isInteger())
                )
                  throw fail(
                    'DELIVERY_ORDER_LINE_UNAVAILABLE',
                    'Selected order line is unavailable',
                    409,
                  );
                const [reservation] = await tx.$queryRaw<
                  Array<{ reserved: Prisma.Decimal }>
                >(
                  Prisma.sql`SELECT delivery_active_reservations(${context.organizationId}::uuid, ${line.id}::uuid) AS reserved`,
                );
                const remaining = line.orderedQuantity
                  .minus(fulfilledByLine.get(line.id) ?? new Decimal(0))
                  .minus(reservation?.reserved ?? new Decimal(0));
                if (
                  remaining.lessThan(quantity) ||
                  quantity.lessThanOrEqualTo(0)
                )
                  throw fail(
                    'DELIVERY_QUANTITY_UNAVAILABLE',
                    'Scheduled quantity exceeds eligible remaining order quantity',
                    409,
                  );
              }
            }
          }
          const run = await tx.deliveryRun.create({
            data: {
              organizationId: context.organizationId,
              farmId: canonicalFarmId,
              scheduledDate: date(input.scheduledDate),
            },
            include: includeRun,
          });
          await tx.deliveryEvent.create({
            data: {
              organizationId: context.organizationId,
              farmId: canonicalFarmId,
              deliveryRunId: run.id,
              runVersion: 1,
              commandKey: key,
              action: DeliveryEventAction.CREATED,
              toStatus: DeliveryStatus.PLANNED,
              actorUserId: context.userId,
              actorMembershipId: context.membershipId,
              afterState: {
                scheduledDate: input.scheduledDate,
                assignedDriverUserId: null,
                assignedVehicleId: null,
              },
            },
          });
          for (const [index, stopInput] of input.stops.entries()) {
            const stop = await tx.deliveryStop.create({
              data: {
                organizationId: context.organizationId,
                farmId: canonicalFarmId,
                deliveryRunId: run.id,
                orderId: stopInput.orderId,
                stopNumber: index + 1,
                method: stopInput.method,
                scheduledTime: stopInput.scheduledTime,
                deliveryAddress: stopInput.deliveryAddress,
                deliveryInstructions: stopInput.deliveryInstructions,
              },
            });
            for (const line of stopInput.lines)
              await tx.deliveryStopLine.create({
                data: {
                  organizationId: context.organizationId,
                  farmId: canonicalFarmId,
                  deliveryRunId: run.id,
                  deliveryStopId: stop.id,
                  orderId: stopInput.orderId,
                  orderLineId: line.orderLineId,
                  plannedQuantity: new Decimal(line.quantity),
                  unit: line.unit,
                },
              });
          }
          const created = await tx.deliveryRun.findFirstOrThrow({
            where: {
              id: run.id,
              organizationId: context.organizationId,
              farmId: canonicalFarmId,
            },
            include: includeRun,
          });
          await this.receipt(
            tx,
            context,
            canonicalFarmId,
            run.id,
            DeliveryCommandOperation.CREATE_RUN,
            key,
            requestHash,
            1,
          );
          return { status: 201, data: project(created) };
        },
        { isolationLevel: 'ReadCommitted' },
      )
      .catch((error: unknown) => this.translateConflict(error));
  }

  async assign(
    context: OrganizationContext,
    farmId: string,
    runId: string,
    key: string,
    raw: AssignDeliveryRunInputType,
  ) {
    const parsed = new ZodValidationPipe(assignDeliveryRunSchema).transform(
      raw,
    );
    const input: AssignDeliveryRunInputType = {
      ...parsed,
      driverId: canonicalId(parsed.driverId),
      vehicleId: parsed.vehicleId ? canonicalId(parsed.vehicleId) : null,
    };
    return this.change(
      context,
      farmId,
      runId,
      key,
      DeliveryCommandOperation.ASSIGN_RUN,
      input,
      async (tx, run) => {
        if (
          run.status !== DeliveryStatus.PLANNED &&
          run.status !== DeliveryStatus.READY
        )
          throw fail(
            'DELIVERY_STATE_CONFLICT',
            'Only planned or ready runs can be assigned',
          );
        await tx.$queryRaw(
          Prisma.sql`SELECT "userId" FROM delivery_drivers WHERE "organizationId" = ${context.organizationId}::uuid AND "userId" = ${input.driverId}::uuid FOR UPDATE`,
        );
        if (input.vehicleId)
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM delivery_vehicles WHERE "organizationId" = ${context.organizationId}::uuid AND id = ${input.vehicleId}::uuid FOR UPDATE`,
          );
        const driver = await tx.deliveryDriver.findFirst({
          where: {
            organizationId: context.organizationId,
            userId: input.driverId,
            isActive: true,
            isAvailable: true,
            membership: { isActive: true, user: { isActive: true } },
          },
        });
        const vehicle = input.vehicleId
          ? await tx.deliveryVehicle.findFirst({
              where: {
                organizationId: context.organizationId,
                id: input.vehicleId,
                isActive: true,
                isAvailable: true,
              },
            })
          : null;
        if (!driver || (input.vehicleId && !vehicle))
          throw fail(
            'DELIVERY_RESOURCE_UNAVAILABLE',
            'Selected driver or vehicle is unavailable',
            409,
          );
        return {
          action: DeliveryEventAction.ASSIGNED,
          operation: DeliveryCommandOperation.ASSIGN_RUN,
          data: {
            assignedDriverUserId: input.driverId,
            assignedVehicleId: input.vehicleId,
          },
        };
      },
      input.expectedVersion,
    );
  }

  async unassign(
    context: OrganizationContext,
    farmId: string,
    runId: string,
    key: string,
    expectedVersion: number,
  ) {
    return this.change(
      context,
      farmId,
      runId,
      key,
      DeliveryCommandOperation.UNASSIGN_RUN,
      { expectedVersion },
      async (_tx, run) => {
        if (
          run.status !== DeliveryStatus.PLANNED &&
          run.status !== DeliveryStatus.READY
        )
          throw fail(
            'DELIVERY_STATE_CONFLICT',
            'Only planned or ready runs can be unassigned',
          );
        if (!run.assignedDriverUserId && !run.assignedVehicleId)
          throw fail('DELIVERY_STATE_CONFLICT', 'Run has no assignment');
        return {
          action: DeliveryEventAction.UNASSIGNED,
          operation: DeliveryCommandOperation.UNASSIGN_RUN,
          data: { assignedDriverUserId: null, assignedVehicleId: null },
        };
      },
      expectedVersion,
    );
  }

  async reschedule(
    context: OrganizationContext,
    farmId: string,
    runId: string,
    key: string,
    raw: RescheduleDeliveryRunInputType,
  ) {
    const input = new ZodValidationPipe(rescheduleDeliveryRunSchema).transform(
      raw,
    );
    return this.change(
      context,
      farmId,
      runId,
      key,
      DeliveryCommandOperation.RESCHEDULE,
      input,
      async (_tx, run) => {
        if (
          run.status !== DeliveryStatus.PLANNED &&
          run.status !== DeliveryStatus.READY
        )
          throw fail(
            'DELIVERY_STATE_CONFLICT',
            'Only planned or ready runs can be rescheduled',
          );
        return {
          action: DeliveryEventAction.RESCHEDULE,
          operation: DeliveryCommandOperation.RESCHEDULE,
          data: { scheduledDate: date(input.scheduledDate) },
        };
      },
      input.expectedVersion,
      input.scheduledDate,
    );
  }

  async cancel(
    context: OrganizationContext,
    farmId: string,
    runId: string,
    key: string,
    raw: Extract<DeliveryTransitionInputType, { action: 'CANCEL' }>,
  ) {
    const input = raw;
    return this.change(
      context,
      farmId,
      runId,
      key,
      DeliveryCommandOperation.CANCEL,
      input,
      async (_tx, run) => {
        if (
          run.status !== DeliveryStatus.PLANNED &&
          run.status !== DeliveryStatus.READY
        )
          throw fail(
            'DELIVERY_STATE_CONFLICT',
            'Only planned or ready runs can be cancelled',
          );
        return {
          action: DeliveryEventAction.CANCEL,
          operation: DeliveryCommandOperation.CANCEL,
          data: { status: DeliveryStatus.CANCELLED },
          reason: input.reason,
          cancelStops: true,
        };
      },
      input.expectedVersion,
    );
  }

  private async change(
    context: OrganizationContext,
    farmId: string,
    runId: string,
    key: string,
    command: DeliveryCommandOperation,
    input: unknown,
    validate: (
      tx: Prisma.TransactionClient,
      run: RunRecord,
    ) => Promise<{
      action: DeliveryEventAction;
      operation: DeliveryCommandOperation;
      data: Prisma.DeliveryRunUncheckedUpdateManyInput;
      reason?: string;
      cancelStops?: boolean;
    }>,
    expectedVersion: number,
    scheduledDate?: string,
  ) {
    farmId = new ZodValidationPipe(resourceIdSchema)
      .transform(farmId)
      .toLowerCase();
    runId = new ZodValidationPipe(resourceIdSchema)
      .transform(runId)
      .toLowerCase();
    key = this.key(key);
    const requestHash = hash(command, { farmId, runId, input });
    return this.prisma
      .$transaction(
        async (tx) => {
          await this.authorize(
            tx,
            context,
            farmId,
            Permission.DELIVERY_DIRECTORY_MANAGE,
          );
          await this.lockCommand(tx, context, key);
          const replay = await this.replay(
            tx,
            context,
            farmId,
            key,
            requestHash,
            command,
          );
          if (replay)
            return { status: replay.status, data: project(replay.run) };
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM delivery_runs WHERE "organizationId" = ${context.organizationId}::uuid AND "farmId" = ${farmId}::uuid AND id = ${runId}::uuid FOR UPDATE`,
          );
          const run = await tx.deliveryRun.findFirst({
            where: {
              id: runId,
              organizationId: context.organizationId,
              farmId,
            },
            include: includeRun,
          });
          if (!run) throw missing();
          if (run.version !== expectedVersion)
            throw fail(
              'DELIVERY_VERSION_CONFLICT',
              'Delivery run changed; reload and retry',
            );
          const mutation = await validate(tx, run);
          const nextVersion = run.version + 1;
          const changed = await tx.deliveryRun.updateMany({
            where: {
              id: run.id,
              organizationId: context.organizationId,
              farmId,
              version: expectedVersion,
            },
            data: { ...mutation.data, version: nextVersion },
          });
          if (changed.count !== 1)
            throw fail(
              'DELIVERY_VERSION_CONFLICT',
              'Delivery run changed; reload and retry',
            );
          if (mutation.cancelStops) {
            for (const stop of run.stops.filter(
              (item) =>
                item.status === DeliveryStatus.PLANNED ||
                item.status === DeliveryStatus.READY,
            )) {
              await tx.deliveryStop.update({
                where: { id: stop.id },
                data: { status: DeliveryStatus.CANCELLED },
              });
              await tx.deliveryEvent.create({
                data: {
                  organizationId: context.organizationId,
                  farmId,
                  deliveryRunId: run.id,
                  deliveryStopId: stop.id,
                  runVersion: nextVersion,
                  commandKey: key,
                  action: DeliveryEventAction.CANCEL,
                  fromStatus: stop.status,
                  toStatus: DeliveryStatus.CANCELLED,
                  actorUserId: context.userId,
                  actorMembershipId: context.membershipId,
                  reason: mutation.reason,
                  beforeState: { scheduledTime: stop.scheduledTime },
                  afterState: { scheduledTime: stop.scheduledTime },
                },
              });
            }
          }
          const after = {
            scheduledDate: scheduledDate ?? localDate(run.scheduledDate),
            assignedDriverUserId:
              mutation.data.assignedDriverUserId === undefined
                ? run.assignedDriverUserId
                : mutation.data.assignedDriverUserId,
            assignedVehicleId:
              mutation.data.assignedVehicleId === undefined
                ? run.assignedVehicleId
                : mutation.data.assignedVehicleId,
          };
          await tx.deliveryEvent.create({
            data: {
              organizationId: context.organizationId,
              farmId,
              deliveryRunId: run.id,
              runVersion: nextVersion,
              commandKey: key,
              action: mutation.action,
              fromStatus: run.status,
              toStatus: (mutation.data.status as DeliveryStatus) ?? run.status,
              actorUserId: context.userId,
              actorMembershipId: context.membershipId,
              reason: mutation.reason ?? null,
              beforeState: {
                scheduledDate: localDate(run.scheduledDate),
                assignedDriverUserId: run.assignedDriverUserId,
                assignedVehicleId: run.assignedVehicleId,
              },
              afterState: after,
            },
          });
          await this.receipt(
            tx,
            context,
            farmId,
            run.id,
            mutation.operation,
            key,
            requestHash,
            nextVersion,
          );
          const updated = await tx.deliveryRun.findFirstOrThrow({
            where: {
              id: run.id,
              organizationId: context.organizationId,
              farmId,
            },
            include: includeRun,
          });
          return { status: 200, data: project(updated) };
        },
        { isolationLevel: 'ReadCommitted' },
      )
      .catch((error: unknown) => this.translateConflict(error));
  }

  private translateConflict(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (['P2002', 'P2004'].includes(error.code) ||
        (error.code === 'P2010' &&
          ['23505', '23514'].includes(String(error.meta?.code))))
    ) {
      throw fail(
        'DELIVERY_CONFLICT',
        'Delivery schedule conflicts with current order quantities, resource assignments, or lifecycle state',
        409,
      );
    }
    throw error;
  }

  private async authorize(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    farmId: string,
    permission: Permission,
  ) {
    const membership = await tx.organizationMembership.findFirst({
      where: {
        id: context.membershipId,
        organizationId: context.organizationId,
        userId: context.userId,
        role: context.role,
        isActive: true,
        organization: { isActive: true },
        user: { isActive: true },
      },
      select: { role: true },
    });
    if (
      !membership ||
      !this.authorization.hasAllPermissions(membership.role, [
        Permission.ORDER_READ,
        permission,
      ])
    )
      throw forbidden();
    const farm = await tx.farm.findFirst({
      where: { AND: [this.farms.farmWhere(context), { id: farmId }] },
      select: { id: true },
    });
    if (!farm) throw forbidden();
  }

  private lockCommand(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    key: string,
  ) {
    return tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${context.organizationId}), hashtext(${'delivery-command:' + key}))`,
    );
  }

  private async replay(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    farmId: string,
    key: string,
    requestHash: string,
    operation: DeliveryCommandOperation,
  ) {
    const receipt = await tx.deliveryCommandReceipt.findFirst({
      where: { organizationId: context.organizationId, key },
    });
    if (!receipt) return null;
    if (
      receipt.actorUserId !== context.userId ||
      receipt.farmId !== farmId ||
      receipt.operation !== operation ||
      receipt.requestHash !== requestHash ||
      receipt.hashVersion !== 1
    )
      throw fail(
        'IDEMPOTENCY_CONFLICT',
        'Idempotency key is already bound to another command',
        409,
      );
    const run = await tx.deliveryRun.findFirst({
      where: {
        id: receipt.deliveryRunId,
        organizationId: context.organizationId,
        farmId: receipt.farmId,
      },
      include: includeRun,
    });
    if (!run) throw missing();
    return { status: receipt.responseStatus, run };
  }

  private receipt(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    farmId: string,
    runId: string,
    operation: DeliveryCommandOperation,
    key: string,
    requestHash: string,
    runVersion: number,
  ) {
    return tx.deliveryCommandReceipt.create({
      data: {
        organizationId: context.organizationId,
        farmId,
        deliveryRunId: runId,
        operation,
        key,
        requestHash,
        hashVersion: 1,
        runVersion,
        actorUserId: context.userId,
        actorMembershipId: context.membershipId,
        responseStatus:
          operation === DeliveryCommandOperation.CREATE_RUN ? 201 : 200,
      },
    });
  }

  private key(raw: string) {
    const parsed = new ZodValidationPipe(
      deliveryRequestHeadersSchema,
    ).transform({ 'idempotency-key': raw });
    return parsed['idempotency-key'].toLowerCase();
  }

  private validateQuery(query: DeliveryRunQuery) {
    new ZodValidationPipe(deliveryRunQuerySchema).transform(query);
  }

  private validateEventQuery(query: DeliveryEventQuery) {
    new ZodValidationPipe(deliveryEventQuerySchema).transform(query);
  }
}
