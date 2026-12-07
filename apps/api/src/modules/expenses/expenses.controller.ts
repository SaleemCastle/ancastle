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
  ExpenseFeedUsageProvenanceListResponse,
  ExpenseListResponse,
  ExpenseResponse,
  ExpenseCostSummaryResponse,
} from '@ancastle/types';
import {
  createExpenseSchema,
  expenseFeedUsageProvenanceQuerySchema,
  expenseCostSummaryQuerySchema,
  expenseQuerySchema,
  linkFeedUsageProvenanceSchema,
  postExpenseSchema,
  recordExpensePaymentSchema,
  resourceIdSchema,
  reverseExpensePaymentSchema,
  updateDraftExpenseSchema,
  voidExpenseSchema,
  type CreateExpenseInput,
  type ExpenseFeedUsageProvenanceQuery,
  type ExpenseCostSummaryQuery,
  type ExpenseQuery,
  type LinkFeedUsageProvenanceInput,
  type RecordExpensePaymentInput,
  type ReverseExpensePaymentInput,
  type UpdateDraftExpenseInput,
  type VoidExpenseInput,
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
import { ExpensesService } from './expenses.service.js';

@Controller('organizations/:organizationId/expenses')
@UseGuards(AuthGuard, AuthorizationGuard)
@OrganizationParam()
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get(':expenseId/feed-usage-provenance')
  @RequirePermissions(Permission.EXPENSE_READ)
  listFeedUsageProvenance(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Query(new ZodValidationPipe(expenseFeedUsageProvenanceQuerySchema))
    query: ExpenseFeedUsageProvenanceQuery,
  ): Promise<ExpenseFeedUsageProvenanceListResponse> {
    return this.expenses.listFeedUsageProvenance(context, id, query);
  }

  @Post(':expenseId/feed-usage-provenance')
  @RequirePermissions(Permission.EXPENSE_MANAGE)
  async linkFeedUsageProvenance(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(linkFeedUsageProvenanceSchema))
    input: LinkFeedUsageProvenanceInput,
    @Headers('idempotency-key') key: string,
  ) {
    return {
      data: await this.expenses.linkFeedUsageProvenance(
        context,
        id,
        input,
        key,
      ),
    };
  }

  @Get()
  @RequirePermissions(Permission.EXPENSE_READ)
  list(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(expenseQuerySchema)) query: ExpenseQuery,
  ): Promise<ExpenseListResponse> {
    return this.expenses.list(context, query);
  }

  @Get('summary')
  @RequirePermissions(Permission.EXPENSE_READ)
  costSummary(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(expenseCostSummaryQuerySchema))
    query: ExpenseCostSummaryQuery,
  ): Promise<ExpenseCostSummaryResponse> {
    return this.expenses.costSummary(context, query);
  }

  @Get(':expenseId')
  @RequirePermissions(Permission.EXPENSE_READ)
  async get(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema)) id: string,
  ): Promise<ExpenseResponse> {
    return { data: await this.expenses.get(context, id) };
  }

  @Post()
  @RequirePermissions(Permission.EXPENSE_MANAGE)
  async create(
    @CurrentOrganization() context: OrganizationContext,
    @Body(new ZodValidationPipe(createExpenseSchema)) input: CreateExpenseInput,
    @Headers('idempotency-key') key: string,
  ): Promise<ExpenseResponse> {
    return { data: await this.expenses.create(context, input, key) };
  }

  @Patch(':expenseId/draft')
  @RequirePermissions(Permission.EXPENSE_MANAGE)
  async updateDraft(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(updateDraftExpenseSchema))
    input: UpdateDraftExpenseInput,
    @Headers('idempotency-key') key: string,
  ): Promise<ExpenseResponse> {
    return { data: await this.expenses.updateDraft(context, id, input, key) };
  }

  @Post(':expenseId/post')
  @RequirePermissions(Permission.EXPENSE_MANAGE)
  async post(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(postExpenseSchema))
    _unused: unknown,
    @Headers('idempotency-key') key: string,
  ): Promise<ExpenseResponse> {
    return { data: await this.expenses.post(context, id, key) };
  }

  @Post(':expenseId/void')
  @RequirePermissions(Permission.EXPENSE_MANAGE)
  async void(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(voidExpenseSchema)) input: VoidExpenseInput,
    @Headers('idempotency-key') key: string,
  ): Promise<ExpenseResponse> {
    return { data: await this.expenses.void(context, id, input, key) };
  }

  @Post(':expenseId/payments')
  @RequirePermissions(Permission.EXPENSE_MANAGE)
  async recordPayment(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema)) id: string,
    @Body(new ZodValidationPipe(recordExpensePaymentSchema))
    input: RecordExpensePaymentInput,
    @Headers('idempotency-key') key: string,
  ): Promise<ExpenseResponse> {
    return { data: await this.expenses.recordPayment(context, id, input, key) };
  }

  @Post(':expenseId/payment-events/:eventId/reverse')
  @RequirePermissions(Permission.EXPENSE_MANAGE)
  async reversePayment(
    @CurrentOrganization() context: OrganizationContext,
    @Param('expenseId', new ZodValidationPipe(resourceIdSchema))
    expenseId: string,
    @Param('eventId', new ZodValidationPipe(resourceIdSchema)) eventId: string,
    @Body(new ZodValidationPipe(reverseExpensePaymentSchema))
    input: ReverseExpensePaymentInput,
    @Headers('idempotency-key') key: string,
  ): Promise<ExpenseResponse> {
    return {
      data: await this.expenses.reversePayment(
        context,
        expenseId,
        eventId,
        input,
        key,
      ),
    };
  }
}
