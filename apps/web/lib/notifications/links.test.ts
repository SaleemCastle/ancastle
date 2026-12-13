import { describe, expect, it } from 'vitest';
import type { Notification } from '@ancastle/types';
import { notificationEventLabel, notificationSourceHref } from './links';

const notification = (overrides: Partial<Notification> = {}): Notification => ({
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    farmId: null,
    category: 'ORDERS',
    eventType: 'ORDER_CONFIRMED',
    severity: 'ACTION_REQUIRED',
    channel: 'IN_APP',
    source: { type: 'ORDER_EVENT', id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
    occurredAt: '2026-12-13T14:00:00.000Z',
    createdAt: '2026-12-13T14:00:00.000Z',
    readAt: null,
    archivedAt: null,
    expiresAt: '2027-12-13T14:00:00.000Z',
    ...overrides,
});

describe('notification source links', () => {
    it('routes organization source records with the selected tenant context', () => {
        expect(notificationSourceHref(notification(), 'org-id')).toBe(
            '/app/orders/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb?organization=org-id',
        );
    });

    it('uses list routes when event IDs are not resource IDs and scopes farm links safely', () => {
        expect(
            notificationSourceHref(
                notification({
                    farmId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                    category: 'DELIVERY',
                    eventType: 'DELIVERY_FAILED',
                    source: {
                        type: 'DELIVERY_EVENT',
                        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                    },
                }),
                'org-id',
            ),
        ).toBe('/app/delivery-runs?organization=org-id&farm=cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    });

    it('links overdue delivery reminders to their run and renders readable event names', () => {
        expect(
            notificationSourceHref(
                notification({
                    farmId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                    category: 'DELIVERY',
                    eventType: 'DELIVERY_OVERDUE_REMINDER',
                    source: {
                        type: 'DELIVERY_OVERDUE_REMINDER',
                        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                    },
                }),
                'org-id',
            ),
        ).toBe(
            '/app/delivery-runs/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb?organization=org-id&farm=cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        );
        expect(notificationEventLabel('INVOICE_OVERDUE_REMINDER')).toBe('Invoice Overdue Reminder');
    });
});

