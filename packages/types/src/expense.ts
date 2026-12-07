export const EXPENSE_STATUSES = ['DRAFT', 'POSTED', 'VOIDED'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const EXPENSE_PAYMENT_STATUSES = ['UNPAID', 'PARTIALLY_PAID', 'PAID'] as const;
export type ExpensePaymentStatus = (typeof EXPENSE_PAYMENT_STATUSES)[number];

export type ExpenseAttribution =
    { scope: 'FARM'; farmId: string } | { scope: 'SHARED_UNALLOCATED' };

export interface ExpenseCategory {
    id: string;
    name: string;
    isDefault: boolean;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface ExpenseSourceReference {
    type: 'INVENTORY_RECEIPT';
    inventoryMovementId: string;
}

/** This link preserves purchase-to-usage provenance only; it carries no JMD value. */
export interface ExpenseFeedUsageProvenance {
    classification: 'QUANTITY_PROVENANCE_ONLY';
    inventoryMovementId: string;
    feedUsageId: string;
    inventoryItemId: string;
    flockId: string;
    quantity: string;
    unit: 'EACH' | 'KG' | 'G' | 'L' | 'ML';
    occurredAt: string;
    isReversed: boolean;
    actorMembershipId: string;
    createdAt: string;
}

export interface ExpenseFeedUsageProvenanceListResponse {
    data: ExpenseFeedUsageProvenance[];
    meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export interface ExpenseLifecycleEvent {
    id: string;
    type: 'POSTED' | 'VOIDED';
    actorMembershipId: string;
    reason: string | null;
    createdAt: string;
}

export type ExpensePaymentEvent =
    | {
          id: string;
          type: 'RECORDED';
          amount: string;
          paymentDate: string;
          method: string;
          evidenceReference: string | null;
          actorMembershipId: string;
          createdAt: string;
      }
    | {
          id: string;
          type: 'REVERSED';
          reversesEventId: string;
          reason: string;
          actorMembershipId: string;
          createdAt: string;
      };

export interface Expense {
    id: string;
    categoryId: string;
    occurredOn: string;
    amount: string;
    currency: 'JMD';
    description: string;
    reference: string | null;
    supplierId: string | null;
    attribution: ExpenseAttribution;
    sourceReferences: ExpenseSourceReference[];
    status: ExpenseStatus;
    paymentStatus: ExpensePaymentStatus;
    events: ExpenseLifecycleEvent[];
    paymentEvents: ExpensePaymentEvent[];
    recordedByMembershipId: string;
    createdAt: string;
    updatedAt: string;
}

export interface ExpenseCategoryResponse {
    data: ExpenseCategory;
}

export interface ExpenseCategoryListResponse {
    data: ExpenseCategory[];
    meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export interface ExpenseResponse {
    data: Expense;
}

export interface ExpenseListResponse {
    data: Expense[];
    meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
}
