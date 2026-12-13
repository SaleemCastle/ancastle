import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_EVENT_TYPES,
} from '@ancastle/types';
import { z } from 'zod';
import { notificationEventPolicy } from './notification-job-policy.js';

export const EXTERNAL_NOTIFICATION_CHANNELS = [
  'EMAIL',
  'SMS',
  'WHATSAPP',
] as const;

export type ExternalNotificationChannel =
  (typeof EXTERNAL_NOTIFICATION_CHANNELS)[number];

export const EXTERNAL_NOTIFICATION_ADAPTERS = Symbol(
  'EXTERNAL_NOTIFICATION_ADAPTERS',
);

const channelSchema = z.enum(EXTERNAL_NOTIFICATION_CHANNELS);
const recipientSchema = z
  .object({ value: z.string().trim().min(1).max(254), verified: z.boolean() })
  .strict();
const consentSchema = z
  .object({
    channel: channelSchema,
    category: z.enum(NOTIFICATION_CATEGORIES),
    state: z.enum(['OPTED_IN', 'OPTED_OUT']),
    recipient: z.string().trim().min(1).max(254),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .strict();
const templateSchema = z
  .object({
    key: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/),
    parameters: z
      .record(z.string(), z.string().max(500))
      .refine((parameters) => Object.keys(parameters).length <= 20),
  })
  .strict();

export const externalNotificationDispatchSchema = z
  .object({
    channel: channelSchema,
    category: z.enum(NOTIFICATION_CATEGORIES),
    eventType: z.enum(NOTIFICATION_EVENT_TYPES),
    recipient: recipientSchema,
    consent: consentSchema.nullable(),
    template: templateSchema,
    idempotencyKey: z.uuid(),
  })
  .strict();

export type ExternalNotificationDispatch = z.infer<
  typeof externalNotificationDispatchSchema
>;

export interface ExternalNotificationAdapterRequest {
  channel: ExternalNotificationChannel;
  recipient: string;
  template: ExternalNotificationDispatch['template'];
  idempotencyKey: string;
}

export interface ExternalNotificationAdapter {
  readonly channel: ExternalNotificationChannel;
  send(request: ExternalNotificationAdapterRequest): Promise<void>;
}

export type ExternalNotificationDispatchResult =
  | { status: 'ACCEPTED' }
  | { status: 'DISABLED' }
  | { status: 'SUPPRESSED'; reason: 'INVALID_REQUEST' }
  | {
      status: 'SUPPRESSED';
      reason:
        | 'CONSENT_REQUIRED'
        | 'OPTED_OUT'
        | 'RECIPIENT_UNVERIFIED'
        | 'INVALID_RECIPIENT'
        | 'CATEGORY_MISMATCH';
    }
  | { status: 'FAILED'; reason: 'ADAPTER_FAILURE' };

function normalizedRecipient(
  channel: ExternalNotificationChannel,
  value: string,
): string | null {
  if (channel === 'EMAIL') {
    const email = z.email().safeParse(value.trim());
    return email.success && value.trim().length <= 254
      ? value.trim().toLowerCase()
      : null;
  }

  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}

@Injectable()
export class NotificationChannelBoundary {
  private readonly logger = new Logger(NotificationChannelBoundary.name);

  constructor(
    @Inject(EXTERNAL_NOTIFICATION_ADAPTERS)
    private readonly adapters: readonly ExternalNotificationAdapter[],
  ) {}

  async dispatch(
    rawRequest: unknown,
  ): Promise<ExternalNotificationDispatchResult> {
    const parsed = externalNotificationDispatchSchema.safeParse(rawRequest);
    if (!parsed.success) {
      return { status: 'SUPPRESSED', reason: 'INVALID_REQUEST' };
    }

    const request = parsed.data;
    if (
      notificationEventPolicy(request.eventType).category !== request.category
    ) {
      return { status: 'SUPPRESSED', reason: 'CATEGORY_MISMATCH' };
    }
    if (!request.recipient.verified) {
      return { status: 'SUPPRESSED', reason: 'RECIPIENT_UNVERIFIED' };
    }

    const recipient = normalizedRecipient(
      request.channel,
      request.recipient.value,
    );
    if (!recipient) {
      return { status: 'SUPPRESSED', reason: 'INVALID_RECIPIENT' };
    }
    if (
      !request.consent ||
      request.consent.channel !== request.channel ||
      request.consent.category !== request.category
    ) {
      return { status: 'SUPPRESSED', reason: 'CONSENT_REQUIRED' };
    }
    if (
      normalizedRecipient(request.channel, request.consent.recipient) !==
      recipient
    ) {
      return { status: 'SUPPRESSED', reason: 'CONSENT_REQUIRED' };
    }
    if (request.consent.state === 'OPTED_OUT') {
      return { status: 'SUPPRESSED', reason: 'OPTED_OUT' };
    }

    const adapter = this.adapters.find(
      (candidate) => candidate.channel === request.channel,
    );
    if (!adapter) return { status: 'DISABLED' };

    try {
      await adapter.send({
        channel: request.channel,
        recipient,
        template: request.template,
        idempotencyKey: request.idempotencyKey,
      });
      return { status: 'ACCEPTED' };
    } catch {
      this.logger.error(
        `External notification adapter failed (${request.channel}, ${request.eventType})`,
      );
      return { status: 'FAILED', reason: 'ADAPTER_FAILURE' };
    }
  }
}
