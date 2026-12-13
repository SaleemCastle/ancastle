import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  NotificationChannelBoundary,
  type ExternalNotificationAdapter,
  type ExternalNotificationDispatch,
} from './notification-channel-boundary.js';

const baseRequest: ExternalNotificationDispatch = {
  channel: 'EMAIL',
  category: 'ORDERS',
  eventType: 'ORDER_CONFIRMED',
  recipient: { value: '  Farm.Owner@example.com ', verified: true },
  consent: {
    channel: 'EMAIL',
    category: 'ORDERS',
    state: 'OPTED_IN',
    recipient: 'farm.owner@example.com',
    updatedAt: '2026-12-13T12:00:00.000Z',
  },
  template: {
    key: 'order.confirmed',
    parameters: { orderNumber: 'ORD-1001' },
  },
  idempotencyKey: '55555555-5555-4555-8555-555555555555',
};

function adapter(
  channel: ExternalNotificationAdapter['channel'],
  send: ExternalNotificationAdapter['send'] = vi
    .fn()
    .mockResolvedValue(undefined),
): ExternalNotificationAdapter {
  return { channel, send };
}

describe('notification external channel boundary', () => {
  it('keeps delivery disabled when no approved adapter is registered', async () => {
    const boundary = new NotificationChannelBoundary([]);

    await expect(boundary.dispatch(baseRequest)).resolves.toEqual({
      status: 'DISABLED',
    });
  });

  it('rejects malformed dispatch input without exposing validation details', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const boundary = new NotificationChannelBoundary([adapter('EMAIL', send)]);

    await expect(
      boundary.dispatch({ ...baseRequest, unexpected: 'value' }),
    ).resolves.toEqual({
      status: 'SUPPRESSED',
      reason: 'INVALID_REQUEST',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['missing consent', { consent: null }, 'CONSENT_REQUIRED'],
    [
      'consent for another channel',
      {
        consent: {
          ...baseRequest.consent!,
          channel: 'SMS',
        },
      },
      'CONSENT_REQUIRED',
    ],
    [
      'consent for another recipient',
      {
        consent: { ...baseRequest.consent!, recipient: 'another@example.com' },
      },
      'CONSENT_REQUIRED',
    ],
    [
      'an explicit opt-out',
      {
        consent: { ...baseRequest.consent!, state: 'OPTED_OUT' },
      },
      'OPTED_OUT',
    ],
    [
      'an unverified recipient',
      { recipient: { value: 'owner@example.com', verified: false } },
      'RECIPIENT_UNVERIFIED',
    ],
    ['a category mismatch', { category: 'PAYMENTS' }, 'CATEGORY_MISMATCH'],
    [
      'an invalid email recipient',
      { recipient: { value: 'not-an-email', verified: true } },
      'INVALID_RECIPIENT',
    ],
  ] as const)(
    'suppresses %s without contacting the adapter',
    async (_case, overrides, reason) => {
      const send = vi.fn().mockResolvedValue(undefined);
      const boundary = new NotificationChannelBoundary([
        adapter('EMAIL', send),
      ]);

      await expect(
        boundary.dispatch({ ...baseRequest, ...overrides }),
      ).resolves.toEqual({ status: 'SUPPRESSED', reason });
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('normalizes a verified, consented recipient and forwards only the boundary payload', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const boundary = new NotificationChannelBoundary([adapter('EMAIL', send)]);

    await expect(boundary.dispatch(baseRequest)).resolves.toEqual({
      status: 'ACCEPTED',
    });
    expect(send).toHaveBeenCalledWith({
      channel: 'EMAIL',
      recipient: 'farm.owner@example.com',
      template: {
        key: 'order.confirmed',
        parameters: { orderNumber: 'ORD-1001' },
      },
      idempotencyKey: '55555555-5555-4555-8555-555555555555',
    });
  });

  it('accepts only E.164 recipients for SMS and WhatsApp', async () => {
    for (const channel of ['SMS', 'WHATSAPP'] as const) {
      const send = vi.fn().mockResolvedValue(undefined);
      const boundary = new NotificationChannelBoundary([
        adapter(channel, send),
      ]);
      const request = {
        ...baseRequest,
        channel,
        recipient: { value: '+18765550123', verified: true },
        consent: {
          ...baseRequest.consent!,
          channel,
          recipient: '+18765550123',
        },
      };

      await expect(boundary.dispatch(request)).resolves.toEqual({
        status: 'ACCEPTED',
      });
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0]?.[0].recipient).toBe('+18765550123');
    }
  });

  it('returns a safe failure and logs no recipient, template data, or adapter error', async () => {
    const secretRecipient = 'private-farm-owner@example.com';
    const secretParameter = 'private payment evidence';
    const secretError = 'provider credential: live-secret';
    const send = vi.fn().mockRejectedValue(new Error(secretError));
    const boundary = new NotificationChannelBoundary([adapter('EMAIL', send)]);
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    await expect(
      boundary.dispatch({
        ...baseRequest,
        recipient: { value: secretRecipient, verified: true },
        consent: {
          ...baseRequest.consent!,
          recipient: secretRecipient,
        },
        template: {
          key: 'order.confirmed',
          parameters: { detail: secretParameter },
        },
      }),
    ).resolves.toEqual({ status: 'FAILED', reason: 'ADAPTER_FAILURE' });
    expect(log).toHaveBeenCalledOnce();
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain(secretRecipient);
    expect(logged).not.toContain(secretParameter);
    expect(logged).not.toContain(secretError);
    log.mockRestore();
  });
});
