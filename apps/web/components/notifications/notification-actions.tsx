'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import type { ManagementActionState } from '@/lib/management/action-state';
import {
    markAllNotificationsReadAction,
    markNotificationReadAction,
    markNotificationUnreadAction,
} from '@/app/app/notifications/actions';

export function NotificationReadAction({
    organization,
    notificationId,
    read,
}: {
    organization: string;
    notificationId: string;
    read: boolean;
}) {
    const action = read ? markNotificationUnreadAction : markNotificationReadAction;
    const [state, submit, pending] = useActionState<ManagementActionState, FormData>(action, {});

    return (
        <form action={submit} className="space-y-1">
            <input type="hidden" name="organization" value={organization} />
            <input type="hidden" name="notificationId" value={notificationId} />
            <Button type="submit" variant="outline" size="sm" disabled={pending}>
                {pending ? 'Savingâ€¦' : read ? 'Mark unread' : 'Mark read'}
            </Button>
            {state.error && (
                <p role="alert" className="text-xs text-destructive">
                    {state.error}
                </p>
            )}
            {state.success && (
                <p role="status" className="text-xs text-muted-foreground">
                    {state.success}
                </p>
            )}
        </form>
    );
}

export function MarkAllNotificationsRead({ organization }: { organization: string }) {
    const [state, submit, pending] = useActionState<ManagementActionState, FormData>(
        markAllNotificationsReadAction,
        {},
    );

    return (
        <form action={submit} className="space-y-1">
            <input type="hidden" name="organization" value={organization} />
            <Button type="submit" variant="outline" disabled={pending}>
                {pending ? 'Marking readâ€¦' : 'Mark all read'}
            </Button>
            {state.error && (
                <p role="alert" className="text-xs text-destructive">
                    {state.error}
                </p>
            )}
            {state.success && (
                <p role="status" className="text-xs text-muted-foreground">
                    {state.success}
                </p>
            )}
        </form>
    );
}

