'use server';

import {
    notificationBulkReadResponseSchema,
    notificationCategorySchema,
    notificationPreferenceResponseSchema,
    notificationReadCommandSchema,
    notificationResponseSchema,
    resourceIdSchema,
    updateNotificationPreferenceSchema,
} from '@ancastle/validation';
import { managementApi } from '@/lib/management/api';
import { formValue, runOrganizationMutation, validateForm } from '@/lib/management/mutation';
import type { ManagementActionState } from '@/lib/management/action-state';

function value(form: FormData, field: string): string {
    const result = formValue(form, field);
    return typeof result === 'string' ? result.trim() : '';
}

async function notificationCommand(
    form: FormData,
    endpoint: (organizationId: string, notificationId: string) => string,
    success: string,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'organization:read', async (organizationId) => {
        const notificationId = validateForm(resourceIdSchema, value(form, 'notificationId'));
        await managementApi(endpoint(organizationId, notificationId), notificationResponseSchema, {
            method: 'POST',
            body: JSON.stringify(validateForm(notificationReadCommandSchema, {})),
        });
        return { success, refresh: true };
    });
}

export async function markNotificationReadAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return notificationCommand(
        form,
        (organizationId, notificationId) =>
            `organizations/${organizationId}/notifications/${notificationId}/read`,
        'Notification marked as read.',
    );
}

export async function markNotificationUnreadAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return notificationCommand(
        form,
        (organizationId, notificationId) =>
            `organizations/${organizationId}/notifications/${notificationId}/unread`,
        'Notification marked as unread.',
    );
}

export async function markAllNotificationsReadAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'organization:read', async (organizationId) => {
        const result = await managementApi(
            `organizations/${organizationId}/notifications/read`,
            notificationBulkReadResponseSchema,
            {
                method: 'POST',
                body: JSON.stringify(validateForm(notificationReadCommandSchema, {})),
            },
        );
        return {
            success: `${result.data.updatedCount} notifications marked as read.`,
            refresh: true,
        };
    });
}

export async function updateNotificationPreferenceAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'organization:read', async (organizationId) => {
        const category = validateForm(notificationCategorySchema, value(form, 'category'));
        const enabled = value(form, 'inAppEnabled');
        const input = validateForm(updateNotificationPreferenceSchema, {
            inAppEnabled: enabled === 'true',
        });
        if (enabled !== 'true' && enabled !== 'false')
            return { error: 'Choose whether this category is enabled.' };
        await managementApi(
            `organizations/${organizationId}/notification-preferences/${category}`,
            notificationPreferenceResponseSchema,
            { method: 'PATCH', body: JSON.stringify(input) },
        );
        return { success: 'Notification preference saved.', refresh: true };
    });
}

