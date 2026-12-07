import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  ExpenseCategory as ExpenseCategoryDto,
  ExpenseCategoryListResponse,
} from '@ancastle/types';
import type {
  CreateExpenseCategoryInput,
  ExpenseCategoryQuery,
  UpdateExpenseCategoryInput,
} from '@ancastle/validation';
import { expenseIdempotencyKeySchema } from '@ancastle/validation';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  ExpenseCommandOperation,
  Prisma,
} from '../../generated/prisma/client.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { Permission } from '../authorization/permissions.js';

const categorySelect = {
  id: true,
  defaultKey: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ExpenseCategorySelect;

type CategoryRecord = Prisma.ExpenseCategoryGetPayload<{
  select: typeof categorySelect;
}>;

const defaultCategories = [
  ['FEED', 'Feed'],
  ['LIVESTOCK', 'Livestock'],
  ['VETERINARY', 'Veterinary'],
  ['LABOUR', 'Labour'],
  ['UTILITIES', 'Utilities'],
  ['TRANSPORT', 'Transport'],
  ['EQUIPMENT', 'Equipment'],
  ['MAINTENANCE', 'Maintenance'],
  ['PACKAGING', 'Packaging'],
  ['OTHER', 'Other'],
] as const;

function project(record: CategoryRecord): ExpenseCategoryDto {
  return {
    id: record.id,
    name: record.name,
    isDefault: record.defaultKey !== null,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function commandHash(operation: ExpenseCommandOperation, value: unknown) {
  return createHash('sha256')
    .update(
      `m7-expense-category:${operation.toLowerCase()}:v1\0${JSON.stringify(value)}`,
    )
    .digest('hex');
}

type CategoryCommand =
  | {
      operation: typeof ExpenseCommandOperation.CREATE_CATEGORY;
      targetId?: never;
      input: CreateExpenseCategoryInput;
      write: (tx: Prisma.TransactionClient) => Promise<CategoryRecord>;
    }
  | {
      operation: typeof ExpenseCommandOperation.UPDATE_CATEGORY;
      targetId: string;
      input: UpdateExpenseCategoryInput;
      write: (tx: Prisma.TransactionClient) => Promise<CategoryRecord>;
    }
  | {
      operation: typeof ExpenseCommandOperation.ARCHIVE_CATEGORY;
      targetId: string;
      input: Record<string, never>;
      write: (tx: Prisma.TransactionClient) => Promise<CategoryRecord>;
    };

@Injectable()
export class ExpenseCategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async list(
    context: OrganizationContext,
    input: ExpenseCategoryQuery,
  ): Promise<ExpenseCategoryListResponse> {
    await this.ensureDefaults(context.organizationId);
    const where: Prisma.ExpenseCategoryWhereInput = {
      organizationId: context.organizationId,
      ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
      ...(input.search
        ? { name: { contains: input.search, mode: 'insensitive' } }
        : {}),
    };
    const [records, totalItems] = await this.prisma.$transaction(
      [
        this.prisma.expenseCategory.findMany({
          where,
          select: categorySelect,
          skip: (input.page - 1) * input.pageSize,
          take: input.pageSize,
          orderBy: [{ defaultKey: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        }),
        this.prisma.expenseCategory.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      data: records.map(project),
      meta: {
        page: input.page,
        pageSize: input.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / input.pageSize),
      },
    };
  }

  async get(
    context: OrganizationContext,
    id: string,
  ): Promise<ExpenseCategoryDto> {
    const record = await this.prisma.expenseCategory.findFirst({
      where: { id, organizationId: context.organizationId },
      select: categorySelect,
    });
    if (!record) throw this.notFound();
    return project(record);
  }

  create(
    context: OrganizationContext,
    input: CreateExpenseCategoryInput,
    key: string,
  ) {
    return this.execute(context, key, {
      operation: ExpenseCommandOperation.CREATE_CATEGORY,
      input,
      write: (tx) =>
        tx.expenseCategory.create({
          data: { organizationId: context.organizationId, name: input.name },
          select: categorySelect,
        }),
    });
  }

  update(
    context: OrganizationContext,
    id: string,
    input: UpdateExpenseCategoryInput,
    key: string,
  ) {
    return this.execute(context, key, {
      operation: ExpenseCommandOperation.UPDATE_CATEGORY,
      targetId: id,
      input,
      write: async (tx) => {
        const [record] = await tx.expenseCategory.updateManyAndReturn({
          where: { id, organizationId: context.organizationId },
          data: { name: input.name },
          select: categorySelect,
        });
        if (!record) throw this.notFound();
        return record;
      },
    });
  }

  archive(context: OrganizationContext, id: string, key: string) {
    return this.execute(context, key, {
      operation: ExpenseCommandOperation.ARCHIVE_CATEGORY,
      targetId: id,
      input: {},
      write: async (tx) => {
        const [record] = await tx.expenseCategory.updateManyAndReturn({
          where: { id, organizationId: context.organizationId },
          data: { isActive: false },
          select: categorySelect,
        });
        if (!record) throw this.notFound();
        return record;
      },
    });
  }

  private async execute(
    context: OrganizationContext,
    key: string,
    command: CategoryCommand,
  ): Promise<ExpenseCategoryDto> {
    key = new ZodValidationPipe(expenseIdempotencyKeySchema)
      .transform(key)
      .toLowerCase();
    await this.ensureDefaults(context.organizationId);
    const request = {
      ...(command.targetId ? { categoryId: command.targetId } : {}),
      ...command.input,
    };
    const requestHash = commandHash(command.operation, request);
    try {
      const record = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT id FROM "organizations"
          WHERE id = ${context.organizationId}::uuid
          FOR UPDATE
        `;
        if (
          !this.authorization.hasPermission(
            context.role,
            Permission.EXPENSE_CATEGORY_MANAGE,
          )
        ) {
          throw this.forbidden();
        }

        const prior = await tx.expenseCommandReceipt.findUnique({
          where: {
            organizationId_key: { organizationId: context.organizationId, key },
          },
        });
        if (prior) {
          if (
            prior.actorMembershipId !== context.membershipId ||
            prior.operation !== command.operation ||
            prior.requestHash !== requestHash ||
            !prior.expenseCategoryId ||
            (command.targetId && prior.expenseCategoryId !== command.targetId)
          ) {
            throw new BusinessException(
              'IDEMPOTENCY_CONFLICT',
              'Idempotency key is already bound to another category command',
              409,
            );
          }
          const replay = await tx.expenseCategory.findFirst({
            where: {
              id: prior.expenseCategoryId,
              organizationId: context.organizationId,
            },
            select: categorySelect,
          });
          if (!replay) throw this.notFound();
          return replay;
        }

        const created = await command.write(tx);
        await tx.expenseCommandReceipt.create({
          data: {
            organizationId: context.organizationId,
            key,
            operation: command.operation,
            requestHash,
            expenseCategoryId: created.id,
            actorMembershipId: context.membershipId,
          },
        });
        return created;
      });
      return project(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new BusinessException(
          'EXPENSE_CATEGORY_NAME_EXISTS',
          'An expense category with this name already exists in this organization',
          409,
        );
      }
      throw error;
    }
  }

  private ensureDefaults(organizationId: string) {
    const now = new Date();
    return this.prisma.expenseCategory.createMany({
      data: defaultCategories.map(([defaultKey, name]) => ({
        organizationId,
        defaultKey,
        name,
        createdAt: now,
        updatedAt: now,
      })),
      skipDuplicates: true,
    });
  }

  private notFound() {
    return new BusinessException(
      'EXPENSE_CATEGORY_NOT_FOUND',
      'Expense category was not found',
      404,
    );
  }

  private forbidden() {
    return new BusinessException(
      'FORBIDDEN',
      'You do not have permission to perform this action',
      403,
    );
  }
}
