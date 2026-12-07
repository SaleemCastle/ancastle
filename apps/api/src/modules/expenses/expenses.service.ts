import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  Expense as ExpenseDto,
  ExpenseAttribution,
  ExpenseListResponse,
  ExpensePaymentStatus,
  ExpenseFeedUsageProvenance,
  ExpenseFeedUsageProvenanceListResponse,
  ExpenseCostSummaryResponse,
} from '@ancastle/types';
import {
  expenseIdempotencyKeySchema,
  type CreateExpenseInput,
  type ExpenseQuery,
  type ExpenseCostSummaryQuery,
  type ExpenseFeedUsageProvenanceQuery,
  type LinkFeedUsageProvenanceInput,
  type RecordExpensePaymentInput,
  type ReverseExpensePaymentInput,
  type UpdateDraftExpenseInput,
  type VoidExpenseInput,
} from '@ancastle/validation';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  ExpenseCommandOperation,
  ExpensePaymentEventType,
  ExpenseStatus,
  Prisma,
  type ExpenseCommandOperation as ExpenseOperation,
} from '../../generated/prisma/client.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { OrganizationContext } from '../authorization/organization-context.js';
import { FarmAccessService } from '../authorization/farm-access.service.js';
import { Permission } from '../authorization/permissions.js';

const includeExpense = {
  events: { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] },
  paymentEvents: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
  sourceReferences: { orderBy: [{ createdAt: 'asc' as const }] },
} satisfies Prisma.ExpenseInclude;

type ExpenseRecord = Prisma.ExpenseGetPayload<{
  include: typeof includeExpense;
}>;
type Client = PrismaService | Prisma.TransactionClient;

const includeProvenance = {
  feedUsage: {
    include: {
      inventoryItem: { select: { unit: true } },
      reversals: { select: { id: true } },
    },
  },
} satisfies Prisma.ExpenseFeedUsageProvenanceInclude;
type ProvenanceWithUsage = Prisma.ExpenseFeedUsageProvenanceGetPayload<{
  include: typeof includeProvenance;
}>;

const fault = (code: string, message: string, status = 409) =>
  new BusinessException(code, message, status);

function moneyToCents(value: Prisma.Decimal | string): bigint {
  const [whole, fraction = '00'] =
    typeof value === 'string' ? value.split('.') : value.toFixed(2).split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}

function exactJmd(value: string): string {
  const [whole, fraction = ''] = value.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

function paymentStatus(record: ExpenseRecord): ExpensePaymentStatus {
  if (record.status !== ExpenseStatus.POSTED) return 'UNPAID';
  const reversals = new Set(
    record.paymentEvents
      .filter((event) => event.type === ExpensePaymentEventType.REVERSED)
      .map((event) => event.reversesEventId),
  );
  const paid = record.paymentEvents.reduce(
    (sum, event) =>
      event.type === ExpensePaymentEventType.RECORDED &&
      !reversals.has(event.id) &&
      event.amount
        ? sum + moneyToCents(event.amount)
        : sum,
    0n,
  );
  if (paid === 0n) return 'UNPAID';
  return paid === moneyToCents(record.amount) ? 'PAID' : 'PARTIALLY_PAID';
}

function project(record: ExpenseRecord): ExpenseDto {
  return {
    id: record.id,
    categoryId: record.categoryId,
    occurredOn: record.occurredOn.toISOString().slice(0, 10),
    amount: record.amount.toFixed(2),
    currency: 'JMD',
    description: record.description,
    reference: record.reference,
    supplierId: record.supplierId,
    attribution:
      record.attribution === 'FARM'
        ? { scope: 'FARM', farmId: record.farmId! }
        : { scope: 'SHARED_UNALLOCATED' },
    sourceReferences: record.sourceReferences.map((source) => ({
      type: 'INVENTORY_RECEIPT',
      inventoryMovementId: source.inventoryMovementId,
    })),
    status: record.status,
    paymentStatus: paymentStatus(record),
    events: record.events.map((event) => ({
      id: event.id,
      type: event.type,
      actorMembershipId: event.actorMembershipId,
      reason: event.reason,
      createdAt: event.createdAt.toISOString(),
    })),
    paymentEvents: record.paymentEvents.map((event) =>
      event.type === ExpensePaymentEventType.RECORDED
        ? {
            id: event.id,
            type: event.type,
            amount: event.amount!.toFixed(2),
            paymentDate: event.paymentDate!.toISOString().slice(0, 10),
            method: event.method!,
            evidenceReference: event.evidenceReference,
            actorMembershipId: event.actorMembershipId,
            createdAt: event.createdAt.toISOString(),
          }
        : {
            id: event.id,
            type: event.type,
            reversesEventId: event.reversesEventId!,
            reason: event.reason!,
            actorMembershipId: event.actorMembershipId,
            createdAt: event.createdAt.toISOString(),
          },
    ),
    recordedByMembershipId: record.recordedByMembershipId,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function projectProvenance(
  record: ProvenanceWithUsage,
): ExpenseFeedUsageProvenance {
  return {
    classification: 'QUANTITY_PROVENANCE_ONLY',
    inventoryMovementId: record.inventoryMovementId,
    feedUsageId: record.feedUsageId,
    inventoryItemId: record.inventoryItemId,
    flockId: record.feedUsage.flockId,
    quantity: record.feedUsage.quantity.toFixed(3),
    unit: record.feedUsage.inventoryItem.unit,
    occurredAt: record.feedUsage.occurredAt.toISOString(),
    isReversed: record.feedUsage.reversals.length > 0,
    actorMembershipId: record.actorMembershipId,
    createdAt: record.createdAt.toISOString(),
  };
}

function hashRequest(operation: ExpenseOperation, input: unknown): string {
  return createHash('sha256')
    .update(
      `m7-expense:${operation.toLowerCase()}:v1\0${JSON.stringify(input)}`,
    )
    .digest('hex');
}

type Command = {
  context: OrganizationContext;
  permission: typeof Permission.EXPENSE_MANAGE;
  key: string;
  operation: ExpenseOperation;
  input: unknown;
  targetExpenseId?: string;
  action: (tx: Prisma.TransactionClient) => Promise<string>;
};

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly farms: FarmAccessService,
  ) {}

  async list(
    context: OrganizationContext,
    query: ExpenseQuery,
  ): Promise<ExpenseListResponse> {
    return this.prisma.$transaction(
      async (tx) => {
        const farmIds = await this.visibleFarmIds(tx, context, query.farmId);
        const filters: Prisma.Sql[] = [
          Prisma.sql`e."organizationId" = ${context.organizationId}::uuid`,
        ];
        if (farmIds !== null) {
          filters.push(
            farmIds.length
              ? Prisma.sql`(e.attribution = 'SHARED_UNALLOCATED'::"ExpenseAttribution" OR e."farmId" IN (${Prisma.join(farmIds.map((id) => Prisma.sql`${id}::uuid`))}))`
              : Prisma.sql`e.attribution = 'SHARED_UNALLOCATED'::"ExpenseAttribution"`,
          );
        }
        if (query.categoryId)
          filters.push(Prisma.sql`e."categoryId" = ${query.categoryId}::uuid`);
        if (query.farmId)
          filters.push(Prisma.sql`e."farmId" = ${query.farmId}::uuid`);
        if (query.attribution)
          filters.push(
            Prisma.sql`e.attribution = ${query.attribution}::"ExpenseAttribution"`,
          );
        if (query.status)
          filters.push(Prisma.sql`e.status = ${query.status}::"ExpenseStatus"`);
        if (query.occurredFrom)
          filters.push(
            Prisma.sql`e."occurredOn" >= ${new Date(`${query.occurredFrom}T00:00:00.000Z`)}::date`,
          );
        if (query.occurredTo)
          filters.push(
            Prisma.sql`e."occurredOn" <= ${new Date(`${query.occurredTo}T00:00:00.000Z`)}::date`,
          );
        if (query.search) {
          const search = `%${query.search}%`;
          filters.push(
            Prisma.sql`(e.description ILIKE ${search} OR e.reference ILIKE ${search})`,
          );
        }

        const paidFilter = this.paymentStatusFilter(query.paymentStatus);
        if (paidFilter) filters.push(paidFilter);
        const cte = Prisma.sql`WITH active_paid AS (
          SELECT p."organizationId", p."expenseId", COALESCE(sum(p.amount), 0) AS amount
          FROM "expense_payment_events" p
          WHERE p."organizationId" = ${context.organizationId}::uuid
            AND p.type = 'RECORDED'::"ExpensePaymentEventType"
            AND NOT EXISTS (
              SELECT 1 FROM "expense_payment_events" r
              WHERE r."organizationId" = p."organizationId"
                AND r."expenseId" = p."expenseId"
                AND r.type = 'REVERSED'::"ExpensePaymentEventType"
                AND r."reversesEventId" = p.id
            )
          GROUP BY p."organizationId", p."expenseId"
        )`;
        const fromWhere = Prisma.sql`FROM "expenses" e
          LEFT JOIN active_paid paid
            ON paid."organizationId" = e."organizationId" AND paid."expenseId" = e.id
          WHERE ${Prisma.join(filters, ' AND ')}`;
        const [{ totalItems }] = await tx.$queryRaw<{ totalItems: bigint }[]>`
          ${cte} SELECT count(*) AS "totalItems" ${fromWhere}
        `;
        const sortColumn =
          query.sortBy === 'amount'
            ? 'e."amount"'
            : query.sortBy === 'createdAt'
              ? 'e."createdAt"'
              : 'e."occurredOn"';
        const direction = query.sortDirection === 'asc' ? 'ASC' : 'DESC';
        const ids = await tx.$queryRaw<{ id: string }[]>`
          ${cte} SELECT e.id ${fromWhere}
          ORDER BY ${Prisma.raw(sortColumn)} ${Prisma.raw(direction)}, e.id ASC
          LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}
        `;
        const records = ids.length
          ? await tx.expense.findMany({
              where: {
                organizationId: context.organizationId,
                id: { in: ids.map(({ id }) => id) },
              },
              include: includeExpense,
            })
          : [];
        const byId = new Map(records.map((record) => [record.id, record]));
        return {
          data: ids.flatMap(({ id }) => {
            const record = byId.get(id);
            return record ? [project(record)] : [];
          }),
          meta: {
            page: query.page,
            pageSize: query.pageSize,
            totalItems: Number(totalItems),
            totalPages: Math.ceil(Number(totalItems) / query.pageSize),
          },
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async costSummary(
    context: OrganizationContext,
    query: ExpenseCostSummaryQuery,
  ): Promise<ExpenseCostSummaryResponse> {
    return this.prisma.$transaction(
      async (tx) => {
        const farmIds = await this.visibleFarmIds(tx, context, query.farmId);
        const filters: Prisma.Sql[] = [
          Prisma.sql`e."organizationId" = ${context.organizationId}::uuid`,
          Prisma.sql`e.status = 'POSTED'::"ExpenseStatus"`,
        ];
        if (farmIds !== null) {
          filters.push(
            farmIds.length
              ? Prisma.sql`(e.attribution = 'SHARED_UNALLOCATED'::"ExpenseAttribution" OR e."farmId" IN (${Prisma.join(farmIds.map((id) => Prisma.sql`${id}::uuid`))}))`
              : Prisma.sql`e.attribution = 'SHARED_UNALLOCATED'::"ExpenseAttribution"`,
          );
        }
        if (query.categoryId)
          filters.push(Prisma.sql`e."categoryId" = ${query.categoryId}::uuid`);
        if (query.farmId)
          filters.push(Prisma.sql`e."farmId" = ${query.farmId}::uuid`);
        if (query.attribution)
          filters.push(
            Prisma.sql`e.attribution = ${query.attribution}::"ExpenseAttribution"`,
          );
        if (query.occurredFrom)
          filters.push(
            Prisma.sql`e."occurredOn" >= ${new Date(`${query.occurredFrom}T00:00:00.000Z`)}::date`,
          );
        if (query.occurredTo)
          filters.push(
            Prisma.sql`e."occurredOn" <= ${new Date(`${query.occurredTo}T00:00:00.000Z`)}::date`,
          );

        const where = Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}`;
        const fromWhere = Prisma.sql`FROM "expenses" e ${where}`;
        const [totals] = await tx.$queryRaw<
          {
            totalPosted: string;
            farmAttributedTotal: string;
            sharedUnallocatedTotal: string;
          }[]
        >`
          SELECT
            COALESCE(sum(e.amount), 0)::text AS "totalPosted",
            COALESCE(sum(e.amount) FILTER (WHERE e.attribution = 'FARM'::"ExpenseAttribution"), 0)::text AS "farmAttributedTotal",
            COALESCE(sum(e.amount) FILTER (WHERE e.attribution = 'SHARED_UNALLOCATED'::"ExpenseAttribution"), 0)::text AS "sharedUnallocatedTotal"
          ${fromWhere}
        `;
        const byDate = await tx.$queryRaw<{ date: string; amount: string }[]>`
          SELECT to_char(e."occurredOn", 'YYYY-MM-DD') AS date, sum(e.amount)::text AS amount
          ${fromWhere}
          GROUP BY e."occurredOn"
          ORDER BY e."occurredOn" ASC
        `;
        const byCategory = await tx.$queryRaw<
          {
            categoryId: string;
            categoryName: string;
            amount: string;
          }[]
        >`
          SELECT e."categoryId", c.name AS "categoryName", sum(e.amount)::text AS amount
          FROM "expenses" e
          JOIN "expense_categories" c
            ON c.id = e."categoryId" AND c."organizationId" = e."organizationId"
          ${where}
          GROUP BY e."categoryId", c.name
          ORDER BY sum(e.amount) DESC, c.name ASC
        `;
        const byFarm = await tx.$queryRaw<
          {
            farmId: string;
            farmName: string;
            amount: string;
          }[]
        >`
          SELECT e."farmId", f.name AS "farmName", sum(e.amount)::text AS amount
          FROM "expenses" e
          JOIN "farms" f
            ON f.id = e."farmId" AND f."organizationId" = e."organizationId"
          ${where}
          AND e."farmId" IS NOT NULL
          GROUP BY e."farmId", f.name
          ORDER BY sum(e.amount) DESC, f.name ASC
        `;
        return {
          data: {
            currency: 'JMD',
            occurredFrom: query.occurredFrom ?? null,
            occurredTo: query.occurredTo ?? null,
            totalPosted: exactJmd(totals!.totalPosted),
            farmAttributedTotal: exactJmd(totals!.farmAttributedTotal),
            sharedUnallocatedTotal: exactJmd(totals!.sharedUnallocatedTotal),
            byDate: byDate.map((row) => ({
              ...row,
              amount: exactJmd(row.amount),
            })),
            byCategory: byCategory.map((row) => ({
              ...row,
              amount: exactJmd(row.amount),
            })),
            byFarm: byFarm.map((row) => ({
              ...row,
              amount: exactJmd(row.amount),
            })),
          },
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async get(context: OrganizationContext, id: string): Promise<ExpenseDto> {
    const record = await this.prisma.$transaction(
      async (tx) => {
        const farmIds = await this.visibleFarmIds(tx, context);
        return tx.expense.findFirst({
          where: {
            organizationId: context.organizationId,
            id,
            ...(farmIds === null
              ? {}
              : {
                  OR: [
                    { attribution: 'SHARED_UNALLOCATED' },
                    { farmId: { in: farmIds } },
                  ],
                }),
          },
          include: includeExpense,
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
    if (!record) throw this.notFound();
    return project(record);
  }

  async listFeedUsageProvenance(
    context: OrganizationContext,
    expenseId: string,
    query: ExpenseFeedUsageProvenanceQuery,
  ): Promise<ExpenseFeedUsageProvenanceListResponse> {
    expenseId = expenseId.toLowerCase();
    return this.prisma.$transaction(
      async (tx) => {
        const expense = await this.findExpense(tx, context, expenseId);
        if (!expense) throw this.notFound();
        const where = {
          organizationId: context.organizationId,
          expenseId,
        };
        const totalItems = await tx.expenseFeedUsageProvenance.count({ where });
        const records = await tx.expenseFeedUsageProvenance.findMany({
          where,
          include: includeProvenance,
          orderBy: [{ createdAt: 'asc' }, { feedUsageId: 'asc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        });
        return {
          data: records.map(projectProvenance),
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

  async linkFeedUsageProvenance(
    context: OrganizationContext,
    expenseId: string,
    input: LinkFeedUsageProvenanceInput,
    key: string,
  ): Promise<ExpenseFeedUsageProvenance> {
    expenseId = expenseId.toLowerCase();
    const normalized = {
      expenseId,
      inventoryMovementId: input.inventoryMovementId.toLowerCase(),
      feedUsageId: input.feedUsageId.toLowerCase(),
    };
    await this.execute({
      context,
      permission: Permission.EXPENSE_MANAGE,
      key,
      operation: ExpenseCommandOperation.LINK_FEED_USAGE_PROVENANCE,
      targetExpenseId: expenseId,
      input: normalized,
      action: async (tx) => {
        const expense = await this.findExpense(tx, context, expenseId);
        if (!expense) throw this.notFound();
        if (expense.status !== ExpenseStatus.POSTED)
          throw fault(
            'EXPENSE_NOT_POSTED',
            'Feed usage provenance requires a posted expense',
          );
        const source = await tx.expenseSourceReference.findFirst({
          where: {
            organizationId: context.organizationId,
            expenseId,
            inventoryMovementId: normalized.inventoryMovementId,
          },
          select: {
            sourceFarmId: true,
            inventoryItemId: true,
          },
        });
        if (!source)
          throw fault(
            'EXPENSE_RECEIPT_NOT_FOUND',
            'Receipt is not linked to this expense',
            404,
          );
        const usage = await tx.feedUsage.findFirst({
          where: {
            organizationId: context.organizationId,
            farmId: source.sourceFarmId,
            inventoryItemId: source.inventoryItemId,
            id: normalized.feedUsageId,
            reversesUsageId: null,
          },
          select: { id: true, flockId: true },
        });
        if (!usage)
          throw fault(
            'FEED_USAGE_NOT_FOUND',
            'Feed usage was not found for this receipt farm and item',
            404,
          );
        await tx.expenseFeedUsageProvenance.create({
          data: {
            organizationId: context.organizationId,
            expenseId,
            farmId: source.sourceFarmId,
            flockId: usage.flockId,
            inventoryItemId: source.inventoryItemId,
            inventoryMovementId: normalized.inventoryMovementId,
            feedUsageId: usage.id,
            actorMembershipId: context.membershipId,
          },
        });
        return expenseId;
      },
    });
    const record = await this.prisma.expenseFeedUsageProvenance.findUnique({
      where: {
        organizationId_expenseId_inventoryMovementId_feedUsageId: {
          organizationId: context.organizationId,
          expenseId,
          inventoryMovementId: normalized.inventoryMovementId,
          feedUsageId: normalized.feedUsageId,
        },
      },
      include: includeProvenance,
    });
    if (!record) throw this.notFound();
    return projectProvenance(record);
  }

  create(
    context: OrganizationContext,
    input: CreateExpenseInput,
    key: string,
  ): Promise<ExpenseDto> {
    const normalized = this.normalizeExpenseInput(input);
    return this.execute({
      context,
      permission: Permission.EXPENSE_MANAGE,
      key,
      operation: ExpenseCommandOperation.CREATE_EXPENSE,
      input: normalized,
      action: async (tx) => {
        await this.validateExpenseReferences(tx, context, normalized);
        const expenseId = randomUUID();
        await tx.expense.create({
          data: {
            id: expenseId,
            organizationId: context.organizationId,
            farmId:
              normalized.attribution.scope === 'FARM'
                ? normalized.attribution.farmId
                : null,
            categoryId: normalized.categoryId,
            supplierId: normalized.supplierId ?? null,
            recordedByMembershipId: context.membershipId,
            attribution: normalized.attribution.scope,
            occurredOn: new Date(`${normalized.occurredOn}T00:00:00.000Z`),
            amount: new Prisma.Decimal(normalized.amount),
            description: normalized.description,
            reference: normalized.reference ?? null,
          },
        });
        await this.addSourceReferences(tx, context, expenseId, normalized);
        return expenseId;
      },
    });
  }

  updateDraft(
    context: OrganizationContext,
    expenseId: string,
    input: UpdateDraftExpenseInput,
    key: string,
  ): Promise<ExpenseDto> {
    expenseId = expenseId.toLowerCase();
    const normalized = this.normalizeUpdateInput(input);
    return this.execute({
      context,
      permission: Permission.EXPENSE_MANAGE,
      key,
      operation: ExpenseCommandOperation.UPDATE_DRAFT_EXPENSE,
      targetExpenseId: expenseId,
      input: normalized,
      action: async (tx) => {
        const current = await this.findExpense(tx, context, expenseId);
        if (!current) throw this.notFound();
        if (current.status !== ExpenseStatus.DRAFT)
          throw fault('EXPENSE_NOT_DRAFT', 'Only draft expenses can be edited');
        if (
          current.sourceReferences.length > 0 &&
          normalized.attribution &&
          (normalized.attribution.scope !== 'FARM' ||
            normalized.attribution.farmId !== current.farmId)
        )
          throw fault(
            'EXPENSE_SOURCE_ATTRIBUTION_IMMUTABLE',
            'Farm attribution cannot change after an inventory receipt is linked',
          );
        const currentAttribution: ExpenseAttribution =
          current.attribution === 'FARM'
            ? { scope: 'FARM', farmId: current.farmId! }
            : { scope: 'SHARED_UNALLOCATED' };
        const nextAttribution: ExpenseAttribution =
          normalized.attribution ?? currentAttribution;
        await this.validateExpenseReferences(
          tx,
          context,
          {
            categoryId: normalized.categoryId ?? current.categoryId,
            occurredOn:
              normalized.occurredOn ??
              current.occurredOn.toISOString().slice(0, 10),
            amount: normalized.amount ?? current.amount.toFixed(2),
            description: normalized.description ?? current.description,
            reference:
              normalized.reference === undefined
                ? (current.reference ?? undefined)
                : (normalized.reference ?? undefined),
            supplierId:
              normalized.supplierId === undefined
                ? (current.supplierId ?? undefined)
                : (normalized.supplierId ?? undefined),
            attribution: nextAttribution,
            sourceReferences: normalized.sourceReferences ?? [],
          },
          {
            allowInactiveCategoryId: normalized.categoryId
              ? undefined
              : current.categoryId,
            allowInactiveSupplierId:
              normalized.supplierId === undefined
                ? (current.supplierId ?? undefined)
                : undefined,
          },
        );
        const data: Prisma.ExpenseUpdateManyMutationInput = {
          ...(normalized.categoryId
            ? { categoryId: normalized.categoryId }
            : {}),
          ...(normalized.occurredOn
            ? { occurredOn: new Date(`${normalized.occurredOn}T00:00:00.000Z`) }
            : {}),
          ...(normalized.amount
            ? { amount: new Prisma.Decimal(normalized.amount) }
            : {}),
          ...(normalized.description
            ? { description: normalized.description }
            : {}),
          ...(normalized.reference !== undefined
            ? { reference: normalized.reference }
            : {}),
          ...(normalized.supplierId !== undefined
            ? { supplierId: normalized.supplierId }
            : {}),
          ...(normalized.attribution
            ? {
                attribution: normalized.attribution.scope,
                farmId:
                  normalized.attribution.scope === 'FARM'
                    ? normalized.attribution.farmId
                    : null,
              }
            : {}),
        };
        await tx.expense.update({
          where: {
            organizationId_id: {
              organizationId: context.organizationId,
              id: expenseId,
            },
          },
          data,
        });
        if (normalized.sourceReferences)
          await this.addSourceReferences(tx, context, expenseId, {
            ...normalized,
            attribution: nextAttribution,
          });
        return expenseId;
      },
    });
  }

  post(context: OrganizationContext, expenseId: string, key: string) {
    expenseId = expenseId.toLowerCase();
    return this.execute({
      context,
      permission: Permission.EXPENSE_MANAGE,
      key,
      operation: ExpenseCommandOperation.POST_EXPENSE,
      targetExpenseId: expenseId,
      input: { expenseId },
      action: async (tx) => {
        const current = await this.findExpense(tx, context, expenseId);
        if (!current) throw this.notFound();
        if (current.status !== ExpenseStatus.DRAFT)
          throw fault('EXPENSE_NOT_DRAFT', 'Only draft expenses can be posted');
        await tx.expense.update({
          where: {
            organizationId_id: {
              organizationId: context.organizationId,
              id: expenseId,
            },
          },
          data: { status: ExpenseStatus.POSTED },
        });
        await tx.expenseLifecycleEvent.create({
          data: {
            organizationId: context.organizationId,
            expenseId,
            actorMembershipId: context.membershipId,
            type: 'POSTED',
          },
        });
        return expenseId;
      },
    });
  }

  void(
    context: OrganizationContext,
    expenseId: string,
    input: VoidExpenseInput,
    key: string,
  ) {
    expenseId = expenseId.toLowerCase();
    const normalized = { expenseId, reason: input.reason.trim() };
    return this.execute({
      context,
      permission: Permission.EXPENSE_MANAGE,
      key,
      operation: ExpenseCommandOperation.VOID_EXPENSE,
      targetExpenseId: expenseId,
      input: normalized,
      action: async (tx) => {
        const current = await this.findExpense(tx, context, expenseId);
        if (!current) throw this.notFound();
        if (current.status !== ExpenseStatus.POSTED)
          throw fault(
            'EXPENSE_NOT_POSTED',
            'Only posted expenses can be voided',
          );
        const paidStatus = paymentStatus(current);
        if (paidStatus !== 'UNPAID')
          throw fault(
            'EXPENSE_PAYMENTS_ACTIVE',
            'Reverse recorded payment events before voiding this expense',
          );
        await tx.expense.update({
          where: {
            organizationId_id: {
              organizationId: context.organizationId,
              id: expenseId,
            },
          },
          data: { status: ExpenseStatus.VOIDED },
        });
        await tx.expenseLifecycleEvent.create({
          data: {
            organizationId: context.organizationId,
            expenseId,
            actorMembershipId: context.membershipId,
            type: 'VOIDED',
            reason: normalized.reason,
          },
        });
        return expenseId;
      },
    });
  }

  recordPayment(
    context: OrganizationContext,
    expenseId: string,
    input: RecordExpensePaymentInput,
    key: string,
  ) {
    expenseId = expenseId.toLowerCase();
    const normalized = {
      expenseId,
      amount: input.amount,
      paymentDate: input.paymentDate,
      method: input.method.trim(),
      evidenceReference: input.evidenceReference?.trim() ?? null,
    };
    return this.execute({
      context,
      permission: Permission.EXPENSE_MANAGE,
      key,
      operation: ExpenseCommandOperation.RECORD_EXPENSE_PAYMENT,
      targetExpenseId: expenseId,
      input: normalized,
      action: async (tx) => {
        const current = await this.findExpense(tx, context, expenseId);
        if (!current) throw this.notFound();
        if (current.status !== ExpenseStatus.POSTED)
          throw fault(
            'EXPENSE_NOT_POSTED',
            'Payments require a posted expense',
          );
        const reversals = new Set(
          current.paymentEvents
            .filter((event) => event.type === 'REVERSED')
            .map((event) => event.reversesEventId),
        );
        const paid = current.paymentEvents.reduce(
          (sum, event) =>
            event.type === 'RECORDED' &&
            !reversals.has(event.id) &&
            event.amount
              ? sum + moneyToCents(event.amount)
              : sum,
          0n,
        );
        if (
          paid + moneyToCents(normalized.amount) >
          moneyToCents(current.amount)
        )
          throw fault(
            'EXPENSE_PAYMENT_OVER_AMOUNT',
            'Payment exceeds the expense balance',
          );
        await tx.expensePaymentEvent.create({
          data: {
            organizationId: context.organizationId,
            expenseId,
            actorMembershipId: context.membershipId,
            type: ExpensePaymentEventType.RECORDED,
            amount: new Prisma.Decimal(normalized.amount),
            paymentDate: new Date(`${normalized.paymentDate}T00:00:00.000Z`),
            method: normalized.method,
            evidenceReference: normalized.evidenceReference,
          },
        });
        return expenseId;
      },
    });
  }

  reversePayment(
    context: OrganizationContext,
    expenseId: string,
    eventId: string,
    input: ReverseExpensePaymentInput,
    key: string,
  ) {
    expenseId = expenseId.toLowerCase();
    eventId = eventId.toLowerCase();
    const normalized = { expenseId, eventId, reason: input.reason.trim() };
    return this.execute({
      context,
      permission: Permission.EXPENSE_MANAGE,
      key,
      operation: ExpenseCommandOperation.REVERSE_EXPENSE_PAYMENT,
      targetExpenseId: expenseId,
      input: normalized,
      action: async (tx) => {
        const current = await this.findExpense(tx, context, expenseId);
        if (!current) throw this.notFound();
        if (current.status !== ExpenseStatus.POSTED)
          throw fault(
            'EXPENSE_NOT_POSTED',
            'Payments can only be corrected on posted expenses',
          );
        const event = current.paymentEvents.find((item) => item.id === eventId);
        if (!event || event.type !== ExpensePaymentEventType.RECORDED)
          throw fault(
            'EXPENSE_PAYMENT_EVENT_NOT_FOUND',
            'Payment event was not found',
            404,
          );
        if (
          current.paymentEvents.some((item) => item.reversesEventId === eventId)
        )
          throw fault(
            'EXPENSE_PAYMENT_ALREADY_REVERSED',
            'Payment event has already been reversed',
          );
        await tx.expensePaymentEvent.create({
          data: {
            organizationId: context.organizationId,
            expenseId,
            actorMembershipId: context.membershipId,
            type: ExpensePaymentEventType.REVERSED,
            reversesEventId: eventId,
            reason: normalized.reason,
          },
        });
        return expenseId;
      },
    });
  }

  private async execute(command: Command): Promise<ExpenseDto> {
    const key = new ZodValidationPipe(expenseIdempotencyKeySchema)
      .transform(command.key)
      .toLowerCase();
    const requestHash = hashRequest(command.operation, command.input);
    try {
      const expenseId = await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`
            SELECT id FROM "organizations"
            WHERE id = ${command.context.organizationId}::uuid
            FOR UPDATE
          `;
          await tx.$queryRaw`
            SELECT "id" FROM "organization_memberships"
            WHERE "organizationId" = ${command.context.organizationId}::uuid
              AND "id" = ${command.context.membershipId}::uuid
            FOR SHARE
          `;
          await tx.$queryRaw`
            SELECT "id" FROM "users"
            WHERE "id" = ${command.context.userId}::uuid
            FOR SHARE
          `;
          await this.authorize(tx, command.context, command.permission);
          const prior = await tx.expenseCommandReceipt.findUnique({
            where: {
              organizationId_key: {
                organizationId: command.context.organizationId,
                key,
              },
            },
          });
          if (prior) {
            if (
              prior.actorMembershipId !== command.context.membershipId ||
              prior.operation !== command.operation ||
              prior.requestHash !== requestHash ||
              !prior.expenseId ||
              prior.expenseCategoryId ||
              (command.targetExpenseId &&
                prior.expenseId !== command.targetExpenseId)
            ) {
              throw fault(
                'IDEMPOTENCY_CONFLICT',
                'Idempotency key is already bound to another expense command',
              );
            }
            return prior.expenseId;
          }
          const id = await command.action(tx);
          await tx.expenseCommandReceipt.create({
            data: {
              organizationId: command.context.organizationId,
              key,
              operation: command.operation,
              requestHash,
              expenseId: id,
              actorMembershipId: command.context.membershipId,
            },
          });
          return id;
        },
        { isolationLevel: 'ReadCommitted' },
      );
      const record = await this.findExpense(
        this.prisma,
        command.context,
        expenseId,
      );
      if (!record) throw this.notFound();
      return project(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        if (
          command.operation ===
          ExpenseCommandOperation.LINK_FEED_USAGE_PROVENANCE
        )
          throw fault(
            'EXPENSE_PROVENANCE_ALREADY_LINKED',
            'Feed usage is already linked to this receipt expense',
          );
        throw fault(
          'EXPENSE_SOURCE_ALREADY_RECORDED',
          'A source receipt is already linked to an expense',
        );
      }
      throw error;
    }
  }

  private async authorize(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    permission: typeof Permission.EXPENSE_MANAGE,
  ) {
    const membership = await tx.organizationMembership.findFirst({
      where: {
        id: context.membershipId,
        organizationId: context.organizationId,
        userId: context.userId,
        isActive: true,
        organization: { isActive: true },
        user: { isActive: true },
      },
      select: { role: true },
    });
    if (
      !membership ||
      !this.authorization.hasPermission(membership.role, permission)
    )
      throw new BusinessException(
        'FORBIDDEN',
        'You do not have permission to perform this action',
        403,
      );
  }

  private async visibleFarmIds(
    client: Client,
    context: OrganizationContext,
    requestedFarmId?: string,
  ): Promise<string[] | null> {
    const membership = await client.organizationMembership.findFirst({
      where: {
        id: context.membershipId,
        organizationId: context.organizationId,
        userId: context.userId,
        isActive: true,
        organization: { isActive: true },
        user: { isActive: true },
      },
      select: { role: true },
    });
    if (
      !membership ||
      !this.authorization.hasPermission(
        membership.role,
        Permission.EXPENSE_READ,
      )
    )
      throw new BusinessException(
        'FORBIDDEN',
        'You do not have permission to perform this action',
        403,
      );
    const currentContext = new OrganizationContext(
      context.organizationId,
      context.membershipId,
      context.userId,
      membership.role,
    );
    if (requestedFarmId) {
      const farm = await this.farms.resolve(
        currentContext,
        requestedFarmId,
        client,
      );
      return [farm.farmId];
    }
    if (
      this.authorization.hasPermission(
        membership.role,
        Permission.FARM_ACCESS_ALL,
      )
    )
      return null;
    const records = await client.farm.findMany({
      where: this.farms.farmWhere(currentContext),
      select: { id: true },
    });
    return records.map(({ id }) => id);
  }

  private async findExpense(
    client: Client,
    context: OrganizationContext,
    id: string,
  ): Promise<ExpenseRecord | null> {
    const farmIds = await this.visibleFarmIds(client, context);
    return client.expense.findFirst({
      where: {
        organizationId: context.organizationId,
        id,
        ...(farmIds === null
          ? {}
          : {
              OR: [
                { attribution: 'SHARED_UNALLOCATED' },
                { farmId: { in: farmIds } },
              ],
            }),
      },
      include: includeExpense,
    });
  }

  private paymentStatusFilter(
    status?: ExpensePaymentStatus,
  ): Prisma.Sql | null {
    if (!status) return null;
    if (status === 'UNPAID')
      return Prisma.sql`(e.status <> 'POSTED'::"ExpenseStatus" OR COALESCE(paid.amount, 0) = 0)`;
    if (status === 'PARTIALLY_PAID')
      return Prisma.sql`(e.status = 'POSTED'::"ExpenseStatus" AND COALESCE(paid.amount, 0) > 0 AND paid.amount < e.amount)`;
    return Prisma.sql`(e.status = 'POSTED'::"ExpenseStatus" AND paid.amount = e.amount)`;
  }

  private normalizeExpenseInput(input: CreateExpenseInput): CreateExpenseInput {
    return {
      ...input,
      categoryId: input.categoryId.toLowerCase(),
      supplierId: input.supplierId?.toLowerCase(),
      attribution:
        input.attribution.scope === 'FARM'
          ? { scope: 'FARM', farmId: input.attribution.farmId.toLowerCase() }
          : input.attribution,
      sourceReferences: input.sourceReferences?.map((source) => ({
        ...source,
        inventoryMovementId: source.inventoryMovementId.toLowerCase(),
      })),
    };
  }

  private normalizeUpdateInput(
    input: UpdateDraftExpenseInput,
  ): UpdateDraftExpenseInput {
    return {
      ...input,
      categoryId: input.categoryId?.toLowerCase(),
      supplierId: input.supplierId?.toLowerCase(),
      attribution:
        input.attribution?.scope === 'FARM'
          ? { scope: 'FARM', farmId: input.attribution.farmId.toLowerCase() }
          : input.attribution,
      sourceReferences: input.sourceReferences?.map((source) => ({
        ...source,
        inventoryMovementId: source.inventoryMovementId.toLowerCase(),
      })),
    };
  }

  private async validateExpenseReferences(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    input: CreateExpenseInput,
    options: {
      allowInactiveCategoryId?: string;
      allowInactiveSupplierId?: string;
    } = {},
  ) {
    if (input.attribution.scope === 'FARM')
      await this.farms.resolve(context, input.attribution.farmId, tx);
    const category = await tx.expenseCategory.findFirst({
      where: {
        organizationId: context.organizationId,
        id: input.categoryId,
        ...(options.allowInactiveCategoryId === input.categoryId
          ? {}
          : { isActive: true }),
      },
      select: { id: true },
    });
    if (!category)
      throw fault(
        'EXPENSE_CATEGORY_NOT_FOUND',
        'Active expense category was not found',
        404,
      );
    if (input.supplierId) {
      const supplier = await tx.supplier.findFirst({
        where: {
          organizationId: context.organizationId,
          id: input.supplierId,
          ...(options.allowInactiveSupplierId === input.supplierId
            ? {}
            : { isActive: true }),
        },
        select: { id: true },
      });
      if (!supplier)
        throw fault('SUPPLIER_NOT_FOUND', 'Active supplier was not found', 404);
    }
    if (input.sourceReferences?.length) {
      if (input.attribution.scope !== 'FARM')
        throw fault(
          'EXPENSE_SOURCE_REQUIRES_FARM',
          'Inventory receipts require direct farm attribution',
        );
      const ids = input.sourceReferences.map(
        (source) => source.inventoryMovementId,
      );
      const movements = await tx.inventoryMovement.findMany({
        where: {
          organizationId: context.organizationId,
          id: { in: ids },
          farmId: input.attribution.farmId,
          reason: 'RECEIPT',
        },
        select: { id: true },
      });
      if (movements.length !== ids.length)
        throw fault(
          'EXPENSE_SOURCE_NOT_FOUND',
          'One or more inventory receipts were not found',
          404,
        );
    }
  }

  private async addSourceReferences(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    expenseId: string,
    input: Pick<CreateExpenseInput, 'attribution' | 'sourceReferences'>,
  ) {
    if (!input.sourceReferences?.length) return;
    if (input.attribution.scope !== 'FARM')
      throw fault(
        'EXPENSE_SOURCE_REQUIRES_FARM',
        'Inventory receipts require direct farm attribution',
      );
    const ids = input.sourceReferences.map(
      (source) => source.inventoryMovementId,
    );
    const movements = await tx.inventoryMovement.findMany({
      where: {
        organizationId: context.organizationId,
        id: { in: ids },
        farmId: input.attribution.farmId,
        reason: 'RECEIPT',
      },
      select: { id: true, farmId: true, inventoryItemId: true },
    });
    if (movements.length !== ids.length)
      throw fault(
        'EXPENSE_SOURCE_NOT_FOUND',
        'One or more inventory receipts were not found',
        404,
      );
    await tx.expenseSourceReference.createMany({
      data: movements.map((movement) => ({
        organizationId: context.organizationId,
        expenseId,
        sourceFarmId: movement.farmId,
        inventoryItemId: movement.inventoryItemId,
        inventoryMovementId: movement.id,
      })),
    });
  }

  private notFound() {
    return fault('EXPENSE_NOT_FOUND', 'Expense was not found', 404);
  }
}
