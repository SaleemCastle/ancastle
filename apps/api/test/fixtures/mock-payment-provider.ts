import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  externalPaymentStates,
  type CurrencyRules,
  type ExternalTransaction,
  type PaymentProviderAdapter,
  type ProviderScope,
} from '../../src/modules/payment-provider/payment-provider.contract.js';
import {
  currencyCodePattern,
  fromMinorUnits,
  isPositiveMinorUnits,
} from '../../src/modules/payment-provider/provider-money.js';

export const mockJmd: CurrencyRules = {
  currency: 'JMD',
  scale: 2,
  minimumMinorUnits: '1',
  maximumMinorUnits: '999999999999',
};

const transactionSchema = z.object({
  reference: z.string().regex(/^mock_[a-z0-9-]{1,50}$/),
  money: z.object({
    currency: z.string().regex(currencyCodePattern),
    minorUnits: z.custom<string>(isPositiveMinorUnits),
  }),
  state: z.enum(externalPaymentStates),
});
const eventSchema = transactionSchema.extend({
  type: z.literal('transaction.updated'),
  eventId: z.string().regex(/^evt_[a-z0-9-]{1,50}$/),
  revision: z.number().int().positive().optional(),
});

export function mockProvider(
  configuredScope: ProviderScope,
  secret: string,
  now: () => number,
  snapshots: readonly ExternalTransaction[] = [],
) {
  const scope = Object.freeze({ ...configuredScope });
  if (scope.environment !== 'sandbox')
    throw new Error('Mock requires sandbox scope');

  const sessions = new Map<string, ExternalTransaction>();
  const statuses = new Map<string, ExternalTransaction>();
  for (const snapshot of snapshots) {
    const parsed = transactionSchema.safeParse(snapshot);
    if (!parsed.success || parsed.data.money.currency !== mockJmd.currency)
      throw new Error('Invalid mock transaction snapshot');
    fromMinorUnits(parsed.data.money.minorUnits, mockJmd);
    if (statuses.has(parsed.data.reference))
      throw new Error('Duplicate mock transaction snapshot');
    statuses.set(parsed.data.reference, parsed.data);
  }

  function signature(rawBody: Uint8Array, timestamp: string) {
    return createHmac('sha256', secret)
      .update(
        JSON.stringify([scope.provider, scope.environment, scope.accountId]),
      )
      .update('.' + timestamp + '.')
      .update(rawBody)
      .digest();
  }

  const adapter: PaymentProviderAdapter = {
    scope,
    capabilities: {
      async createSession({ requestId, money, method }) {
        if (
          method !== 'mock-card' ||
          money.currency !== mockJmd.currency ||
          !/^[a-z0-9-]{1,50}$/.test(requestId)
        ) {
          throw new Error('Unsupported mock session input');
        }
        fromMinorUnits(money.minorUnits, mockJmd);
        const reference = 'mock_' + requestId;
        if (statuses.has(reference))
          throw new Error('Mock session reference is already bound');
        const prior = sessions.get(reference);
        if (prior) {
          if (prior.money.minorUnits !== money.minorUnits)
            throw new Error('Session idempotency conflict');
          return { transaction: structuredClone(prior) };
        }
        const transaction: ExternalTransaction = {
          reference,
          money: { currency: money.currency, minorUnits: money.minorUnits },
          state: 'INITIATED',
        };
        sessions.set(reference, transaction);
        return { transaction: structuredClone(transaction) };
      },
      async retrieveStatus(reference) {
        return structuredClone(
          statuses.get(reference) ?? sessions.get(reference),
        );
      },
      webhook: {
        async authenticate({ rawBody, headers }) {
          const supplied = headers['mock-signature'];
          const timestamp = headers['mock-timestamp'];
          if (
            !supplied ||
            !/^[a-f0-9]{64}$/.test(supplied) ||
            !timestamp ||
            !/^[1-9][0-9]{0,9}$/.test(timestamp)
          ) {
            return { kind: 'invalid_signature' };
          }
          if (rawBody.length > 4096) return { kind: 'malformed' };
          if (
            !timingSafeEqual(
              Buffer.from(supplied, 'hex'),
              signature(rawBody, timestamp),
            )
          ) {
            return { kind: 'invalid_signature' };
          }
          const currentTime = now();
          if (!Number.isSafeInteger(currentTime) || currentTime <= 0)
            return { kind: 'invalid_signature' };
          if (Math.abs(currentTime - Number(timestamp)) > 300)
            return { kind: 'stale_signature' };
          try {
            const payload: unknown = JSON.parse(
              new TextDecoder('utf-8', { fatal: true }).decode(rawBody),
            );
            return { kind: 'authenticated', payload };
          } catch {
            return { kind: 'malformed' };
          }
        },
        normalize(payload) {
          const result = eventSchema.safeParse(payload);
          if (!result.success) return undefined;
          const { type: _type, ...event } = result.data;
          return event;
        },
      },
      async currencies() {
        return [{ ...mockJmd }];
      },
      async paymentMethods(currency) {
        return currency === mockJmd.currency ? ['mock-card'] : [];
      },
    },
  };

  return {
    adapter,
    sign(this: void, rawBody: Uint8Array, timestamp: number | string = now()) {
      return {
        rawBody,
        headers: {
          'mock-timestamp': String(timestamp),
          'mock-signature': signature(rawBody, String(timestamp)).toString(
            'hex',
          ),
        },
      };
    },
  };
}
