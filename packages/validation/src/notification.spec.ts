import { describe, expect, it } from 'vitest';
import {
    notificationEventInputSchema,
    notificationJobSchema,
    notificationQuerySchema,
    notificationPreferenceSchema,
    notificationPreferenceResponseSchema,
    notificationResponseSchema,
    notificationSchema,
    updateNotificationPreferenceSchema,
} from './notification.js';

const ids = {
    organizationId: '11111111-1111-4111-8111-111111111111',
    farmId: '22222222-2222-4222-8222-222222222222',
    sourceId: '33333333-3333-4333-8333-333333333333',
    notificationId: '44444444-4444-4444-8444-444444444444',
};
const occurredAt = '2026-12-12T10:00:00.000Z';

describe('notification shared contracts', () => {
    it('accepts a trusted farm-scoped event with matching durable source', () => {
        expect(
            notificationEventInputSchema.parse({
                organizationId: ids.organizationId,
                farmId: ids.farmId,
                eventType: 'DELIVERY_PARTIAL',
                sourceType: 'DELIVERY_EVENT',
                sourceId: ids.sourceId,
                deduplicationKey: `delivery:${ids.sourceId}:partial`,
                occurredAt,
            }),
        ).toMatchObject({ eventType: 'DELIVERY_PARTIAL', farmId: ids.farmId });
        expect(
            notificationEventInputSchema.safeParse({
                organizationId: ids.organizationId,
                farmId: ids.farmId,
                eventType: 'DELIVERY_OVERDUE_REMINDER',
                sourceType: 'DELIVERY_OVERDUE_REMINDER',
                sourceId: ids.sourceId,
                deduplicationKey: `delivery-overdue:${ids.sourceId}:2026-12-12`,
                occurredAt,
            }).success,
        ).toBe(true);
    });

    it('accepts organization-scoped sales and receivables reminders', () => {
        for (const [eventType, sourceType] of [
            ['ORDER_DELIVERY_REMINDER', 'ORDER_DELIVERY_REMINDER'],
            ['INVOICE_DUE_REMINDER', 'INVOICE_DUE_REMINDER'],
            ['INVOICE_OVERDUE_REMINDER', 'INVOICE_OVERDUE_REMINDER'],
        ] as const) {
            expect(
                notificationEventInputSchema.safeParse({
                    organizationId: ids.organizationId,
                    farmId: null,
                    eventType,
                    sourceType,
                    sourceId: ids.sourceId,
                    deduplicationKey: `${eventType}:${ids.sourceId}:2026-12-13`,
                    occurredAt,
                }).success,
            ).toBe(true);
        }
    });

    it('rejects extra fields, mismatched source types, and invalid tenant scope', () => {
        const valid = {
            organizationId: ids.organizationId,
            farmId: null,
            eventType: 'ORDER_CONFIRMED',
            sourceType: 'ORDER_EVENT',
            sourceId: ids.sourceId,
            deduplicationKey: `order:${ids.sourceId}:confirmed`,
            occurredAt,
        };
        expect(
            notificationEventInputSchema.safeParse({ ...valid, userId: ids.sourceId }).success,
        ).toBe(false);
        expect(
            notificationEventInputSchema.safeParse({
                ...valid,
                sourceType: 'PAYMENT_LIFECYCLE_EVENT',
            }).success,
        ).toBe(false);
        expect(
            notificationEventInputSchema.safeParse({ ...valid, farmId: ids.farmId }).success,
        ).toBe(false);
        expect(
            notificationEventInputSchema.safeParse({
                ...valid,
                eventType: 'DELIVERY_FAILED',
                sourceType: 'DELIVERY_EVENT',
            }).success,
        ).toBe(false);
    });

    it('accepts consistent minimal notification projections and rejects tenant identifiers', () => {
        const notification = {
            id: ids.notificationId,
            farmId: null,
            category: 'PAYMENTS',
            eventType: 'PAYMENT_REVERSED',
            severity: 'ACTION_REQUIRED',
            channel: 'IN_APP',
            source: { type: 'PAYMENT_LIFECYCLE_EVENT', id: ids.sourceId },
            occurredAt,
            createdAt: occurredAt,
            readAt: null,
            archivedAt: null,
            expiresAt: '2027-12-12T10:00:00.000Z',
        };
        expect(notificationSchema.parse(notification)).toMatchObject({
            eventType: 'PAYMENT_REVERSED',
            severity: 'ACTION_REQUIRED',
        });
        expect(notificationResponseSchema.parse({ data: notification }).data.eventType).toBe(
            'PAYMENT_REVERSED',
        );
        expect(
            notificationSchema.safeParse({ ...notification, organizationId: ids.organizationId })
                .success,
        ).toBe(false);
        expect(
            notificationSchema.safeParse({ ...notification, severity: 'INFORMATIONAL' }).success,
        ).toBe(false);
    });

    it('defaults absent preferences to enabled and validates preference changes strictly', () => {
        expect(updateNotificationPreferenceSchema.parse({ inAppEnabled: false })).toEqual({
            inAppEnabled: false,
        });
        expect(
            updateNotificationPreferenceSchema.safeParse({
                inAppEnabled: false,
                category: 'DELIVERY',
            }).success,
        ).toBe(false);
        expect(
            notificationPreferenceSchema.safeParse({
                category: 'DELIVERY',
                inAppEnabled: true,
                updatedAt: null,
            }).success,
        ).toBe(true);
        expect(
            notificationPreferenceResponseSchema.safeParse({
                data: { category: 'DELIVERY', inAppEnabled: true, updatedAt: null },
            }).success,
        ).toBe(true);
        expect(
            notificationPreferenceSchema.safeParse({
                category: 'DELIVERY',
                inAppEnabled: true,
                updatedAt: occurredAt,
            }).success,
        ).toBe(true);
    });

    it('validates inbox filters without treating the string false as true', () => {
        expect(notificationQuerySchema.parse({ unreadOnly: 'false', page: '2' })).toMatchObject({
            unreadOnly: false,
            page: 2,
            pageSize: 20,
        });
        expect(
            notificationQuerySchema.parse({ unreadOnly: 'true', category: 'DELIVERY' }),
        ).toMatchObject({ unreadOnly: true, category: 'DELIVERY' });
        expect(notificationQuerySchema.safeParse({ unreadOnly: 'no' }).success).toBe(false);
        expect(notificationQuerySchema.safeParse({ category: 'UNKNOWN' }).success).toBe(false);
    });

    it('validates durable job state without exposing worker claim tokens', () => {
        expect(
            notificationJobSchema.safeParse({
                id: ids.notificationId,
                organizationId: ids.organizationId,
                farmId: ids.farmId,
                eventType: 'DELIVERY_FAILED',
                severity: 'ACTION_REQUIRED',
                sourceType: 'DELIVERY_EVENT',
                sourceId: ids.sourceId,
                deduplicationKey: `delivery:${ids.sourceId}:failed`,
                occurredAt,
                status: 'PROCESSING',
                attemptCount: 1,
                availableAt: occurredAt,
                lockedUntil: '2026-12-12T10:01:00.000Z',
                processedAt: null,
                lastFailureCode: null,
                createdAt: occurredAt,
            }).success,
        ).toBe(true);
    });
});

