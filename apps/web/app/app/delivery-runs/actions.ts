'use server';

import {
    assignDeliveryRunSchema,
    deliveryCancelSchema,
    createDeliveryRunSchema,
    deliveryOutcomeSchema,
    deliveryRunResponseSchema,
    orderDetailResponseSchema,
    orderListResponseSchema,
    rescheduleDeliveryRunSchema,
    deliveryRunStateSchema,
    deliveryRunExpenseLinkResponseSchema,
    linkDeliveryRunExpenseSchema,
    resourceIdSchema,
} from '@ancastle/validation';
import { headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { authConfig } from '@/lib/auth/config';
import { AuthenticationRejectedError, AuthUnavailableError } from '@/lib/auth/errors';
import { requireApplicationContext } from '@/lib/application/current-context';
import { ApplicationAccessDeniedError } from '@/lib/application/selection';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import type { ManagementActionState } from '@/lib/management/action-state';

const queryText = (value: string) => value.trim().slice(0, 120);

export async function searchDeliveryOrdersAction(
    organizationValue: string,
    farmValue: string,
    searchValue: string,
) {
    const organization = resourceIdSchema.safeParse(organizationValue);
    const farm = resourceIdSchema.safeParse(farmValue);
    if (!organization.success || !farm.success)
        return { data: [], error: 'Choose a valid organization and farm.' };
    try {
        const context = await requireApplicationContext({
            organization: organization.data,
            farm: farm.data,
        });
        const permissions = context.current?.permissions ?? [];
        if (
            !context.current ||
            !permissions.includes('delivery-directory:manage') ||
            !permissions.includes('order:read')
        )
            throw new ManagementApiError('FORBIDDEN');
        const query = new URLSearchParams({ page: '1', pageSize: '20', state: 'CONFIRMED' });
        const search = queryText(searchValue);
        if (search) query.set('search', search);
        const result = await managementApi(
            `organizations/${organization.data}/orders?${query}`,
            orderListResponseSchema,
        );
        return { data: result.data, error: null };
    } catch (error) {
        unstable_rethrow(error);
        return {
            data: [],
            error:
                error instanceof ManagementApiError
                    ? error.message
                    : 'Confirmed orders could not be loaded.',
        };
    }
}

export async function getDeliveryOrderAction(
    organizationValue: string,
    farmValue: string,
    orderValue: string,
) {
    const organization = resourceIdSchema.safeParse(organizationValue);
    const farm = resourceIdSchema.safeParse(farmValue);
    const orderId = resourceIdSchema.safeParse(orderValue);
    if (!organization.success || !farm.success || !orderId.success)
        return { data: null, error: 'Choose a valid order.' };
    try {
        const context = await requireApplicationContext({
            organization: organization.data,
            farm: farm.data,
        });
        const permissions = context.current?.permissions ?? [];
        if (
            !context.current ||
            !permissions.includes('delivery-directory:manage') ||
            !permissions.includes('order:read')
        )
            throw new ManagementApiError('FORBIDDEN');
        const result = await managementApi(
            `organizations/${organization.data}/orders/${orderId.data}`,
            orderDetailResponseSchema,
        );
        if (result.data.commercialState !== 'CONFIRMED')
            return { data: null, error: 'Only confirmed orders can be scheduled.' };
        return { data: result.data, error: null };
    } catch (error) {
        unstable_rethrow(error);
        return {
            data: null,
            error:
                error instanceof ManagementApiError
                    ? error.message
                    : 'The order could not be loaded.',
        };
    }
}

async function runDeliveryMutation(
    form: FormData,
    required: 'delivery-directory:manage' | 'delivery:execute',
    operation: (organization: string, farm: string, key: string) => Promise<string | undefined>,
    successMessage = 'Delivery schedule updated.',
): Promise<ManagementActionState> {
    try {
        if ((await headers()).get('origin') !== authConfig().origin)
            return { error: 'The request could not be verified. Reload and try again.' };
        const organization = resourceIdSchema.parse(form.get('organization'));
        const farm = resourceIdSchema.parse(form.get('farm'));
        const key = resourceIdSchema.parse(form.get('idempotencyKey'));
        const context = await requireApplicationContext({ organization, farm });
        if (!context.current?.permissions.includes(required))
            throw new ManagementApiError('FORBIDDEN');
        const result = await operation(context.current.organization.id, farm, key);
        revalidatePath('/app/delivery-runs');
        if (result) revalidatePath(`/app/delivery-runs/${result}`);
        return { success: successMessage, resourceId: result };
    } catch (error) {
        unstable_rethrow(error);
        if (error instanceof AuthenticationRejectedError)
            return { error: 'Your sign-in has expired. Sign in again before continuing.' };
        if (error instanceof AuthUnavailableError)
            return {
                error: 'The outcome could not be confirmed. Reload the delivery schedule before retrying.',
            };
        if (error instanceof ManagementApiError)
            return {
                error: error.message,
                fields: error.fields,
                refresh: error.status === 403 || error.status === 404 || error.status === 409,
            };
        if (error instanceof ApplicationAccessDeniedError)
            return {
                error: 'Farm access changed. Refresh and choose an authorized farm.',
                refresh: true,
            };
        return { error: 'Check the delivery values and try again.' };
    }
}

export async function createDeliveryRunAction(_state: ManagementActionState, form: FormData) {
    return runDeliveryMutation(
        form,
        'delivery-directory:manage',
        async (organization, farm, key) => {
            const payload = JSON.parse(String(form.get('payload')));
            const input = createDeliveryRunSchema.parse({ ...(payload as object), farmId: farm });
            const result = await managementApi(
                `organizations/${organization}/farms/${farm}/delivery-runs`,
                deliveryRunResponseSchema,
                {
                    method: 'POST',
                    headers: { 'Idempotency-Key': key },
                    body: JSON.stringify(input),
                },
            );
            return result.data.id;
        },
    );
}

export async function assignDeliveryRunAction(_state: ManagementActionState, form: FormData) {
    return runDeliveryMutation(
        form,
        'delivery-directory:manage',
        async (organization, farm, key) => {
            const runId = resourceIdSchema.parse(form.get('runId'));
            const input = assignDeliveryRunSchema.parse({
                driverId: form.get('driverId'),
                vehicleId: form.get('vehicleId') || null,
                expectedVersion: Number(form.get('expectedVersion')),
            });
            await managementApi(
                `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/assignment`,
                deliveryRunResponseSchema,
                {
                    method: 'PUT',
                    headers: { 'Idempotency-Key': key },
                    body: JSON.stringify(input),
                },
            );
            return runId;
        },
    );
}

export async function rescheduleDeliveryRunAction(_state: ManagementActionState, form: FormData) {
    return runDeliveryMutation(
        form,
        'delivery-directory:manage',
        async (organization, farm, key) => {
            const runId = resourceIdSchema.parse(form.get('runId'));
            const input = rescheduleDeliveryRunSchema.parse({
                scheduledDate: form.get('scheduledDate'),
                expectedVersion: Number(form.get('expectedVersion')),
            });
            await managementApi(
                `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/reschedule`,
                deliveryRunResponseSchema,
                {
                    method: 'POST',
                    headers: { 'Idempotency-Key': key },
                    body: JSON.stringify(input),
                },
            );
            return runId;
        },
    );
}

export async function cancelDeliveryRunAction(_state: ManagementActionState, form: FormData) {
    return runDeliveryMutation(
        form,
        'delivery-directory:manage',
        async (organization, farm, key) => {
            const runId = resourceIdSchema.parse(form.get('runId'));
            const input = deliveryCancelSchema.parse({
                action: 'CANCEL',
                expectedVersion: Number(form.get('expectedVersion')),
                reason: form.get('reason'),
            });
            await managementApi(
                `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/cancel`,
                deliveryRunResponseSchema,
                {
                    method: 'POST',
                    headers: { 'Idempotency-Key': key },
                    body: JSON.stringify(input),
                },
            );
            return runId;
        },
    );
}

async function transitionDeliveryRun(
    _state: ManagementActionState,
    form: FormData,
    action: 'READY' | 'DISPATCH',
) {
    const permission = action === 'READY' ? 'delivery-directory:manage' : 'delivery:execute';
    return runDeliveryMutation(form, permission, async (organization, farm, key) => {
        const runId = resourceIdSchema.parse(form.get('runId'));
        const input = deliveryRunStateSchema.parse({
            action,
            expectedVersion: Number(form.get('expectedVersion')),
        });
        const endpoint = action === 'READY' ? 'ready' : 'dispatch';
        await managementApi(
            `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/${endpoint}`,
            deliveryRunResponseSchema,
            {
                method: 'POST',
                headers: { 'Idempotency-Key': key },
                body: JSON.stringify(input),
            },
        );
        return runId;
    });
}

export async function readyDeliveryRunAction(state: ManagementActionState, form: FormData) {
    return transitionDeliveryRun(state, form, 'READY');
}

export async function dispatchDeliveryRunAction(state: ManagementActionState, form: FormData) {
    return transitionDeliveryRun(state, form, 'DISPATCH');
}

export async function unassignDeliveryRunAction(_state: ManagementActionState, form: FormData) {
    return runDeliveryMutation(
        form,
        'delivery-directory:manage',
        async (organization, farm, key) => {
            const runId = resourceIdSchema.parse(form.get('runId'));
            const expectedVersion = Number(form.get('expectedVersion'));
            await managementApi(
                `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/assignment?expectedVersion=${expectedVersion}`,
                deliveryRunResponseSchema,
                {
                    method: 'DELETE',
                    headers: { 'Idempotency-Key': key },
                },
            );
            return runId;
        },
    );
}

export async function recordDeliveryOutcomeAction(_state: ManagementActionState, form: FormData) {
    return runDeliveryMutation(
        form,
        'delivery:execute',
        async (organization, farm, key) => {
            const runId = resourceIdSchema.parse(form.get('runId'));
            const stopId = resourceIdSchema.parse(form.get('stopId'));
            const action = String(form.get('action'));
            const deliveredLines = Array.from(form.entries())
                .filter(([name]) => name.startsWith('quantity-'))
                .flatMap(([name, value]) => {
                    const quantity = String(value).trim();
                    if (!quantity || Number(quantity) <= 0) return [];
                    const orderLineId = resourceIdSchema.parse(name.slice('quantity-'.length));
                    const flockId = form.get(`flock-${orderLineId}`);
                    return [
                        {
                            orderLineId,
                            quantity,
                            unit: String(form.get(`unit-${orderLineId}`)),
                            ...(flockId ? { flockId: String(flockId) } : {}),
                        },
                    ];
                });
            const input = deliveryOutcomeSchema.parse({
                action,
                expectedVersion: Number(form.get('expectedVersion')),
                ...(action !== 'FAIL'
                    ? {
                          deliveredLines,
                          recipientAcknowledgement: form.get('recipientAcknowledgement'),
                      }
                    : {}),
                ...(action === 'PARTIAL' || action === 'FAIL'
                    ? { reason: form.get('reason') }
                    : {}),
            });
            await managementApi(
                `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/stops/${stopId}/outcome`,
                deliveryRunResponseSchema,
                {
                    method: 'POST',
                    headers: { 'Idempotency-Key': key },
                    body: JSON.stringify(input),
                },
            );
            return runId;
        },
        'Delivery outcome recorded.',
    );
}

export async function linkDeliveryRunExpenseAction(form: FormData) {
    const organization = resourceIdSchema.parse(form.get('organization'));
    const farm = resourceIdSchema.parse(form.get('farm'));
    const runId = resourceIdSchema.parse(form.get('runId'));
    const input = linkDeliveryRunExpenseSchema.parse({ expenseId: form.get('expenseId') });
    if ((await headers()).get('origin') !== authConfig().origin)
        throw new ManagementApiError('FORBIDDEN');
    const context = await requireApplicationContext({ organization, farm });
    const permissions = context.current?.permissions ?? [];
    if (
        !context.current ||
        !permissions.includes('delivery-directory:manage') ||
        !permissions.includes('expense:manage')
    )
        throw new ManagementApiError('FORBIDDEN');
    await managementApi(
        `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/expenses`,
        deliveryRunExpenseLinkResponseSchema,
        { method: 'POST', body: JSON.stringify(input) },
    );
    revalidatePath('/app/delivery-runs');
    revalidatePath(`/app/delivery-runs/${runId}`);
}
