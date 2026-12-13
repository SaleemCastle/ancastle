import Link from 'next/link';
import { NOTIFICATION_CATEGORIES } from '@ancastle/types';
import { notificationPreferenceListResponseSchema } from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import { NotificationPreferenceForm } from '@/components/notifications/preference-form';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { ManagementApiError, managementApi } from '@/lib/management/api';

export const metadata = { title: 'Notification Preferences | Ancastle Farms' };

const categoryNames = {
    ORDERS: 'Orders',
    DELIVERY: 'Delivery',
    INVOICES: 'Invoices',
    PAYMENTS: 'Payments',
    EXPENSES: 'Expenses',
    POULTRY: 'Poultry',
    INVENTORY: 'Inventory',
} as const;

export default function NotificationPreferencesPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/notifications/preferences"
            title="Notification preferences"
            render={async (context) => {
                const current = context.current!;
                if (!current.permissions.includes('organization:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const result = await managementApi(
                    `organizations/${current.organization.id}/notification-preferences`,
                    notificationPreferenceListResponseSchema,
                );
                const saved = new Map(
                    result.data.map((item) => [item.category, item.inAppEnabled]),
                );

                return (
                    <div className="mx-auto max-w-3xl space-y-6">
                        <header>
                            <Link
                                href={applicationHref(
                                    '/app/notifications',
                                    current.organization.id,
                                    context.farm?.id,
                                )}
                                className="text-sm font-medium text-primary underline underline-offset-4"
                            >
                                Back to inbox
                            </Link>
                            <p className="mt-5 text-sm font-medium text-primary">YOUR SETTINGS</p>
                            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
                                Notification preferences
                            </h1>
                            <p className="mt-2 text-sm text-muted-foreground">
                                Choose which informational updates appear in your in-app inbox.
                                Action-required alerts remain visible.
                            </p>
                        </header>

                        <div className="divide-y rounded-2xl border bg-card">
                            {NOTIFICATION_CATEGORIES.map((category) => (
                                <section
                                    key={category}
                                    className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                                >
                                    <div>
                                        <h2 className="font-semibold">{categoryNames[category]}</h2>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            In-app updates about{' '}
                                            {categoryNames[category].toLowerCase()}.
                                        </p>
                                    </div>
                                    <NotificationPreferenceForm
                                        organization={current.organization.id}
                                        category={category}
                                        enabled={saved.get(category) ?? true}
                                    />
                                </section>
                            ))}
                        </div>
                    </div>
                );
            }}
        />
    );
}

