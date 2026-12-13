import 'server-only';

import { unstable_rethrow } from 'next/navigation';
import { notificationUnreadCountResponseSchema } from '@ancastle/validation';
import { AuthUnavailableError, AuthenticationRejectedError } from '@/lib/auth/errors';
import { ManagementApiError, managementApi } from '@/lib/management/api';

export async function getNotificationUnreadCount(organizationId: string): Promise<number | null> {
    try {
        const result = await managementApi(
            `organizations/${organizationId}/notifications/unread-count`,
            notificationUnreadCountResponseSchema,
        );
        return result.data.unreadCount;
    } catch (error) {
        unstable_rethrow(error);
        if (
            error instanceof AuthUnavailableError ||
            error instanceof AuthenticationRejectedError ||
            error instanceof ManagementApiError
        )
            return null;
        throw error;
    }
}

