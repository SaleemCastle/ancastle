'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import type { NotificationCategory } from '@ancastle/types';
import type { ManagementActionState } from '@/lib/management/action-state';
import { updateNotificationPreferenceAction } from '@/app/app/notifications/actions';

export function NotificationPreferenceForm({
    organization,
    category,
    enabled,
}: {
    organization: string;
    category: NotificationCategory;
    enabled: boolean;
}) {
    const [state, submit, pending] = useActionState<ManagementActionState, FormData>(
        updateNotificationPreferenceAction,
        {},
    );
    const id = `preference-${category.toLowerCase()}`;

    return (
        <form action={submit} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="organization" value={organization} />
            <input type="hidden" name="category" value={category} />
            <div className="min-w-44 space-y-1">
                <label htmlFor={id} className="text-sm font-medium">
                    In-app notifications
                </label>
                <select
                    id={id}
                    name="inAppEnabled"
                    defaultValue={String(enabled)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                    <option value="true">Enabled</option>
                    <option value="false">Muted</option>
                </select>
            </div>
            <Button type="submit" variant="outline" disabled={pending}>
                {pending ? 'Savingâ€¦' : 'Save'}
            </Button>
            {state.error && (
                <p role="alert" className="w-full text-sm text-destructive">
                    {state.error}
                </p>
            )}
            {state.success && (
                <p role="status" className="w-full text-sm text-muted-foreground">
                    {state.success}
                </p>
            )}
        </form>
    );
}

