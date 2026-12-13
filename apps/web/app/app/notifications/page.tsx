import Link from 'next/link';
import {
    NOTIFICATION_CATEGORIES,
    type Notification,
    type NotificationCategory,
} from '@ancastle/types';
import { notificationListResponseSchema, notificationQuerySchema } from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import {
    MarkAllNotificationsRead,
    NotificationReadAction,
} from '@/components/notifications/notification-actions';
import { Button } from '@/components/ui/button';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { notificationEventLabel, notificationSourceHref } from '@/lib/notifications/links';

export const metadata = { title: 'Notifications | Ancastle Farms' };

const categoryNames: Record<NotificationCategory, string> = {
    ORDERS: 'Orders',
    DELIVERY: 'Delivery',
    INVOICES: 'Invoices',
    PAYMENTS: 'Payments',
    EXPENSES: 'Expenses',
    POULTRY: 'Poultry',
    INVENTORY: 'Inventory',
};

function scalar(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : undefined;
}

function notificationTime(value: string) {
    return new Intl.DateTimeFormat('en-JM', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'America/Jamaica',
    }).format(new Date(value));
}

function NotificationCard({
    notification,
    organization,
}: {
    notification: Notification;
    organization: string;
}) {
    const read = notification.readAt !== null;
    return (
        <article
            className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-start sm:justify-between sm:p-5"
            aria-label={`${read ? 'Read' : 'Unread'} ${notificationEventLabel(notification.eventType)}`}
        >
            <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                    <span
                        className={
                            notification.severity === 'ACTION_REQUIRED'
                                ? 'rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900'
                                : 'rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground'
                        }
                    >
                        {notification.severity === 'ACTION_REQUIRED' ? 'Action required' : 'Update'}
                    </span>
                    <span className="text-xs text-muted-foreground">
                        {categoryNames[notification.category]}
                    </span>
                    {!read && (
                        <span className="size-2 rounded-full bg-primary" aria-label="Unread" />
                    )}
                </div>
                <h2 className="font-semibold tracking-tight">
                    {notificationEventLabel(notification.eventType)}
                </h2>
                <time
                    dateTime={notification.occurredAt}
                    className="block text-sm text-muted-foreground"
                >
                    {notificationTime(notification.occurredAt)} Jamaica time
                </time>
                <Link
                    href={notificationSourceHref(notification, organization)}
                    prefetch={false}
                    className="inline-flex min-h-10 items-center font-medium text-primary underline underline-offset-4 focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    View relevant record
                </Link>
            </div>
            <NotificationReadAction
                organization={organization}
                notificationId={notification.id}
                read={read}
            />
        </article>
    );
}

export default function NotificationsPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/notifications"
            title="Notifications"
            render={async (context, search) => {
                const current = context.current!;
                if (!current.permissions.includes('organization:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const parsed = notificationQuerySchema.safeParse({
                    page: scalar(search.page),
                    pageSize: scalar(search.pageSize),
                    category: scalar(search.category),
                    unreadOnly: scalar(search.unreadOnly) ?? 'false',
                });
                if (!parsed.success) throw new ManagementApiError('VALIDATION_ERROR');

                const query = new URLSearchParams({
                    page: String(parsed.data.page),
                    pageSize: String(parsed.data.pageSize),
                    unreadOnly: String(parsed.data.unreadOnly),
                });
                if (parsed.data.category) query.set('category', parsed.data.category);
                const result = await managementApi(
                    `organizations/${current.organization.id}/notifications?${query}`,
                    notificationListResponseSchema,
                );
                const hrefForPage = (page: number) => {
                    const params = new URLSearchParams({
                        organization: current.organization.id,
                        page: String(page),
                        pageSize: String(parsed.data.pageSize),
                        unreadOnly: String(parsed.data.unreadOnly),
                    });
                    if (context.farm) params.set('farm', context.farm.id);
                    if (parsed.data.category) params.set('category', parsed.data.category);
                    return `/app/notifications?${params}`;
                };

                return (
                    <div className="space-y-6">
                        <header className="flex flex-wrap items-end justify-between gap-4">
                            <div>
                                <p className="text-sm font-medium text-primary">
                                    WORKSPACE UPDATES
                                </p>
                                <h1 className="mt-1 text-3xl font-semibold tracking-tight">
                                    Notifications
                                </h1>
                                <p className="mt-2 text-sm text-muted-foreground">
                                    Updates available to your active organization membership.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Link
                                    href={applicationHref(
                                        '/app/notifications/preferences',
                                        current.organization.id,
                                        context.farm?.id,
                                    )}
                                    className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    Preferences
                                </Link>
                                <MarkAllNotificationsRead organization={current.organization.id} />
                            </div>
                        </header>

                        <form
                            action="/app/notifications"
                            method="get"
                            className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-end"
                        >
                            <input
                                type="hidden"
                                name="organization"
                                value={current.organization.id}
                            />
                            {context.farm && (
                                <input type="hidden" name="farm" value={context.farm.id} />
                            )}
                            <div className="min-w-48 space-y-1">
                                <label
                                    htmlFor="notification-category"
                                    className="text-sm font-medium"
                                >
                                    Category
                                </label>
                                <select
                                    id="notification-category"
                                    name="category"
                                    defaultValue={parsed.data.category ?? ''}
                                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                                >
                                    <option value="">All categories</option>
                                    {NOTIFICATION_CATEGORIES.map((category) => (
                                        <option key={category} value={category}>
                                            {categoryNames[category]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="min-w-48 space-y-1">
                                <label
                                    htmlFor="notification-read-filter"
                                    className="text-sm font-medium"
                                >
                                    Read status
                                </label>
                                <select
                                    id="notification-read-filter"
                                    name="unreadOnly"
                                    defaultValue={String(parsed.data.unreadOnly)}
                                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                                >
                                    <option value="false">All notifications</option>
                                    <option value="true">Unread only</option>
                                </select>
                            </div>
                            <input type="hidden" name="page" value="1" />
                            <Button type="submit" variant="outline">
                                Apply filters
                            </Button>
                        </form>

                        {result.data.length > 0 ? (
                            <div className="space-y-3" aria-label="Notification inbox">
                                {result.data.map((notification) => (
                                    <NotificationCard
                                        key={notification.id}
                                        notification={notification}
                                        organization={current.organization.id}
                                    />
                                ))}
                            </div>
                        ) : (
                            <section className="rounded-2xl border border-dashed bg-card px-5 py-12 text-center">
                                <h2 className="font-semibold">No notifications here</h2>
                                <p className="mt-2 text-sm text-muted-foreground">
                                    Try another filter or check back when there are new updates.
                                </p>
                            </section>
                        )}

                        <nav
                            aria-label="Notification pages"
                            className="flex items-center justify-between gap-4"
                        >
                            <p className="text-sm text-muted-foreground">
                                Page {parsed.data.page} of {Math.max(result.meta.totalPages, 1)} Â·{' '}
                                {result.meta.totalItems} total
                            </p>
                            <div className="flex gap-2">
                                {parsed.data.page > 1 && (
                                    <Link
                                        href={hrefForPage(parsed.data.page - 1)}
                                        className="inline-flex h-9 items-center rounded-lg border px-3 text-sm hover:bg-muted"
                                    >
                                        Previous
                                    </Link>
                                )}
                                {parsed.data.page < result.meta.totalPages && (
                                    <Link
                                        href={hrefForPage(parsed.data.page + 1)}
                                        className="inline-flex h-9 items-center rounded-lg border px-3 text-sm hover:bg-muted"
                                    >
                                        Next
                                    </Link>
                                )}
                            </div>
                        </nav>
                    </div>
                );
            }}
        />
    );
}

