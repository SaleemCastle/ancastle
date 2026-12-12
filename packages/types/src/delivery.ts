import type { ApiResponse, PaginatedResponse } from './api.js';
import type { InventoryUnit } from './index.js';

export const DELIVERY_METHODS = ['DELIVERY', 'PICKUP'] as const;
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];

export const DELIVERY_STATUSES = [
    'PLANNED',
    'READY',
    'IN_TRANSIT',
    'COMPLETED',
    'PARTIALLY_COMPLETED',
    'FAILED',
    'CANCELLED',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DELIVERY_TRANSITION_ACTIONS = [
    'READY',
    'DISPATCH',
    'COMPLETE',
    'PARTIAL',
    'FAIL',
    'CANCEL',
] as const;
export type DeliveryTransitionAction = (typeof DELIVERY_TRANSITION_ACTIONS)[number];

export const DELIVERY_EVENT_ACTIONS = [
    ...DELIVERY_TRANSITION_ACTIONS,
    'CREATED',
    'ASSIGNED',
    'UNASSIGNED',
    'RESCHEDULE',
] as const;
export type DeliveryEventAction = (typeof DELIVERY_EVENT_ACTIONS)[number];

export const DELIVERY_ACKNOWLEDGEMENT_RESULTS = [
    'ACKNOWLEDGED',
    'DECLINED',
    'UNAVAILABLE',
] as const;
export type DeliveryAcknowledgementResult = (typeof DELIVERY_ACKNOWLEDGEMENT_RESULTS)[number];

/** Date and time are local wall-clock values in the fixed America/Jamaica zone. */
export const DELIVERY_TIME_ZONE = 'America/Jamaica' as const;
export type DeliveryTimeZone = typeof DELIVERY_TIME_ZONE;

export interface DeliveryQuantityLineInput {
    orderLineId: string;
    quantity: string;
    unit: InventoryUnit;
}

/** Poultry outcomes may split one order line across farm-eligible flocks. */
export interface DeliveryOutcomeLineInput extends DeliveryQuantityLineInput {
    flockId?: string;
}

export interface DeliveryStopInput {
    orderId: string;
    method: DeliveryMethod;
    scheduledTime: string;
    deliveryAddress: string | null;
    deliveryInstructions: string | null;
    lines: DeliveryQuantityLineInput[];
}

/** farmId selects operational scope; the API must verify farm access independently. */
export interface CreateDeliveryRunInput {
    farmId: string;
    scheduledDate: string;
    stops: DeliveryStopInput[];
}

export interface AssignDeliveryRunInput {
    driverId: string;
    vehicleId: string | null;
    expectedVersion: number;
}

export interface RescheduleDeliveryRunInput {
    scheduledDate: string;
    expectedVersion: number;
}

export type DeliveryTransitionInput =
    | { action: 'READY'; expectedVersion: number }
    | { action: 'DISPATCH'; expectedVersion: number }
    | {
          action: 'COMPLETE';
          expectedVersion: number;
          deliveredLines: DeliveryOutcomeLineInput[];
          recipientAcknowledgement: DeliveryAcknowledgementResult;
      }
    | {
          action: 'PARTIAL';
          expectedVersion: number;
          deliveredLines: DeliveryOutcomeLineInput[];
          reason: string;
          recipientAcknowledgement: DeliveryAcknowledgementResult;
      }
    | { action: 'FAIL' | 'CANCEL'; expectedVersion: number; reason: string };

export type DeliveryOutcomeInput =
    | {
          action: 'COMPLETE';
          expectedVersion: number;
          deliveredLines: DeliveryOutcomeLineInput[];
          recipientAcknowledgement: DeliveryAcknowledgementResult;
      }
    | {
          action: 'PARTIAL';
          expectedVersion: number;
          deliveredLines: DeliveryOutcomeLineInput[];
          reason: string;
          recipientAcknowledgement: DeliveryAcknowledgementResult;
      }
    | { action: 'FAIL'; expectedVersion: number; reason: string };

export type DeliveryRunStateInput = {
    action: 'READY' | 'DISPATCH';
    expectedVersion: number;
};

export interface DeliveryRunQuery {
    page: number;
    pageSize: number;
    farmId?: string;
    status?: DeliveryStatus;
    method?: DeliveryMethod;
    driverId?: string;
    scheduledDateFrom?: string;
    scheduledDateTo?: string;
}

export interface DeliveryLine {
    orderLineId: string;
    plannedQuantity: string;
    deliveredQuantity: string;
    unit: InventoryUnit;
    fulfilmentLineIds: string[];
}

export interface DeliveryStop {
    id: string;
    orderId: string;
    method: DeliveryMethod;
    status: DeliveryStatus;
    scheduledTime: string;
    deliveryAddress: string | null;
    deliveryInstructions: string | null;
    lines: DeliveryLine[];
}

export interface DeliveryRun {
    id: string;
    farmId: string;
    scheduledDate: string;
    status: DeliveryStatus;
    assignedDriverId: string | null;
    assignedVehicleId: string | null;
    version: number;
    stops: DeliveryStop[];
    createdAt: string;
    updatedAt: string;
}

export interface DeliveryEvent {
    id: string;
    runId: string;
    stopId: string | null;
    action: DeliveryEventAction;
    fromStatus: DeliveryStatus | null;
    toStatus: DeliveryStatus;
    actorUserId: string;
    reason: string | null;
    recipientAcknowledgement: DeliveryAcknowledgementResult | null;
    recipientAcknowledgedAt: string | null;
    createdAt: string;
}

export type DeliveryRunResponse = ApiResponse<DeliveryRun>;
export type DeliveryRunListResponse = PaginatedResponse<DeliveryRun>;
export type DeliveryEventListResponse = PaginatedResponse<DeliveryEvent>;

export interface DeliveryRunExpense {
    expenseId: string;
    categoryId: string;
    categoryName: string;
    occurredOn: string;
    amount: string;
    currency: 'JMD';
    description: string;
    linkedByMembershipId: string;
    linkedAt: string;
}

export interface DeliveryRunExpensesResponse {
    data: {
        runId: string;
        currency: 'JMD';
        total: string;
        expenses: DeliveryRunExpense[];
    };
}
export type DeliveryRunExpenseLinkResponse = ApiResponse<DeliveryRunExpense>;

export interface DeliveryDriver {
    userId: string;
    displayName: string | null;
    isAvailable: boolean;
    isActive: boolean;
    membershipActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface DeliveryVehicle {
    id: string;
    registrationCode: string;
    make: string | null;
    model: string | null;
    capacity: { quantity: string; unit: InventoryUnit } | null;
    isAvailable: boolean;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export type DeliveryDriverResponse = ApiResponse<DeliveryDriver>;
export type DeliveryDriverListResponse = PaginatedResponse<DeliveryDriver>;
export type DeliveryVehicleResponse = ApiResponse<DeliveryVehicle>;
export type DeliveryVehicleListResponse = PaginatedResponse<DeliveryVehicle>;

export interface DeliveryDriverQuery {
    page: number;
    pageSize: number;
    search?: string;
    isActive?: boolean;
    isAvailable?: boolean;
}

export interface CreateDeliveryDriverInput {
    userId: string;
}

export interface UpdateDeliveryDriverInput {
    isActive?: boolean;
    isAvailable?: boolean;
}

export interface DeliveryVehicleQuery {
    page: number;
    pageSize: number;
    search?: string;
    isActive?: boolean;
    isAvailable?: boolean;
}

export interface CreateDeliveryVehicleInput {
    registrationCode: string;
    make?: string | null;
    model?: string | null;
    capacity?: { quantity: string; unit: InventoryUnit } | null;
}

export interface UpdateDeliveryVehicleInput {
    registrationCode?: string;
    make?: string | null;
    model?: string | null;
    capacity?: { quantity: string; unit: InventoryUnit } | null;
    isActive?: boolean;
    isAvailable?: boolean;
}
