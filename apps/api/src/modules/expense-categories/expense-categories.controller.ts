import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type {
  ExpenseCategoryListResponse,
  ExpenseCategoryResponse,
} from '@ancastle/types';
import {
  archiveExpenseCategorySchema,
  createExpenseCategorySchema,
  expenseCategoryQuerySchema,
  resourceIdSchema,
  updateExpenseCategorySchema,
  type CreateExpenseCategoryInput,
  type ExpenseCategoryQuery,
  type UpdateExpenseCategoryInput,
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
import { ExpenseCategoriesService } from './expense-categories.service.js';

@Controller('organizations/:organizationId/expense-categories')
@UseGuards(AuthGuard, AuthorizationGuard)
@OrganizationParam()
export class ExpenseCategoriesController {
  constructor(private readonly categories: ExpenseCategoriesService) {}

  @Get()
  @RequirePermissions(Permission.EXPENSE_CATEGORY_READ)
  list(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(expenseCategoryQuerySchema))
    query: ExpenseCategoryQuery,
  ): Promise<ExpenseCategoryListResponse> {
    return this.categories.list(context, query);
  }

  @Get(':categoryId')
  @RequirePermissions(Permission.EXPENSE_CATEGORY_READ)
  async get(
    @CurrentOrganization() context: OrganizationContext,
    @Param('categoryId', new ZodValidationPipe(resourceIdSchema)) id: string,
  ): Promise<ExpenseCategoryResponse> {
    return { data: await this.categories.get(context, id) };
  }

  @Post()
  @RequirePermissions(Permission.EXPENSE_CATEGORY_MANAGE)
  async create(
    @CurrentOrganization() context: OrganizationContext,
    @Body(new ZodValidationPipe(createExpenseCategorySchema))
    input: CreateExpenseCategoryInput,
    @Headers('idempotency-key')
    key: string,
  ): Promise<ExpenseCategoryResponse> {
    return { data: await this.categories.create(context, input, key) };
  }

  @Patch(':categoryId')
  @RequirePermissions(Permission.EXPENSE_CATEGORY_MANAGE)
  async update(
    @CurrentOrganization() context: OrganizationContext,
    @Param('categoryId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateExpenseCategorySchema))
    input: UpdateExpenseCategoryInput,
    @Headers('idempotency-key')
    key: string,
  ): Promise<ExpenseCategoryResponse> {
    return { data: await this.categories.update(context, id, input, key) };
  }

  @Post(':categoryId/archive')
  @RequirePermissions(Permission.EXPENSE_CATEGORY_MANAGE)
  async archive(
    @CurrentOrganization() context: OrganizationContext,
    @Param('categoryId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(archiveExpenseCategorySchema))
    _input: Record<string, never>,
    @Headers('idempotency-key')
    key: string,
  ): Promise<ExpenseCategoryResponse> {
    return { data: await this.categories.archive(context, id, key) };
  }
}
