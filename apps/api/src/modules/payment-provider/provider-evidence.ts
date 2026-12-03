import { z } from 'zod';
import {
  externalPaymentStates,
  type ExternalPaymentState,
  type PaymentProviderAdapter,
  type ProviderEvent,
  type ProviderMoney,
  type ProviderScope,
  type WebhookDelivery,
} from './payment-provider.contract.js';
import { currencyCodePattern, isPositiveMinorUnits } from './provider-money.js';

const opaqueId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[\x21-\x7e]+$/);
const evidenceMoney = z.object({
  currency: z.string().regex(currencyCodePattern),
  minorUnits: z.custom<string>(isPositiveMinorUnits),
});
const eventSchema = z.object({
  eventId: opaqueId,
  reference: opaqueId,
  money: evidenceMoney,
  state: z.enum(externalPaymentStates),
  revision: z.number().int().positive().optional(),
});

interface TransactionMapping {
  readonly scope: ProviderScope;
  readonly organizationId: string;
  readonly customerId: string;
  readonly target: { readonly kind: 'invoice' | 'intent'; readonly id: string };
  readonly reference: string;
  readonly expected: ProviderMoney;
}

type EvidenceDecision =
  | 'disabled'
  | 'unsupported'
  | 'adapter_error'
  | 'invalid_signature'
  | 'stale_signature'
  | 'malformed'
  | 'duplicate'
  | 'event_conflict'
  | 'unknown_reference'
  | 'currency_mismatch'
  | 'amount_mismatch'
  | 'stale_event'
  | 'reconciliation_required'
  | 'accepted';

const allowedTransitions: Record<
  ExternalPaymentState,
  readonly ExternalPaymentState[]
> = {
  INITIATED: ['PENDING', 'SUCCESSFUL', 'FAILED', 'EXPIRED', 'CANCELLED'],
  PENDING: ['SUCCESSFUL', 'FAILED', 'EXPIRED', 'CANCELLED'],
  SUCCESSFUL: [],
  FAILED: [],
  EXPIRED: [],
  CANCELLED: [],
};

/** In-memory reference boundary for one trusted adapter scope. Unwired from Nest. */
export class ProviderEvidence {
  private readonly transactions = new Map<
    string,
    {
      mapping: TransactionMapping;
      state: ExternalPaymentState;
      revision?: number;
    }
  >();
  private readonly events = new Map<string, string>();

  constructor(
    private readonly adapter: PaymentProviderAdapter,
    mappings: readonly TransactionMapping[],
    private readonly enabled = false,
  ) {
    for (const mapping of mappings) {
      if (
        mapping.scope.provider !== adapter.scope.provider ||
        mapping.scope.environment !== adapter.scope.environment ||
        mapping.scope.accountId !== adapter.scope.accountId
      ) {
        throw new Error('Provider transaction mapping has a different scope');
      }
      if (
        !opaqueId.safeParse(mapping.reference).success ||
        !opaqueId.safeParse(mapping.organizationId).success ||
        !opaqueId.safeParse(mapping.customerId).success ||
        !opaqueId.safeParse(mapping.target?.id).success ||
        !['invoice', 'intent'].includes(mapping.target?.kind) ||
        !evidenceMoney.safeParse(mapping.expected).success
      ) {
        throw new Error('Invalid provider transaction mapping');
      }
      if (this.transactions.has(mapping.reference)) {
        throw new Error('Duplicate provider transaction mapping');
      }
      this.transactions.set(mapping.reference, {
        mapping: structuredClone(mapping),
        state: 'INITIATED',
      });
    }
  }

  /** The caller supplies an already authorized organization context. */
  status(
    organizationId: string,
    reference: string,
  ): ExternalPaymentState | undefined {
    const transaction = this.transactions.get(reference);
    if (transaction?.mapping.organizationId === organizationId)
      return transaction.state;
    return undefined;
  }

  async receive(delivery: WebhookDelivery): Promise<EvidenceDecision> {
    if (!this.enabled) return 'disabled';
    const webhook = this.adapter.capabilities.webhook;
    if (
      typeof webhook?.authenticate !== 'function' ||
      typeof webhook.normalize !== 'function'
    )
      return 'unsupported';

    try {
      const authentication = await webhook.authenticate(delivery);
      switch (authentication.kind) {
        case 'invalid_signature':
        case 'stale_signature':
        case 'malformed':
          return authentication.kind;
        case 'authenticated': {
          const event = eventSchema.safeParse(
            webhook.normalize(authentication.payload),
          );
          return event.success ? this.apply(event.data) : 'malformed';
        }
        default:
          return 'adapter_error';
      }
    } catch {
      return 'adapter_error';
    }
  }

  private apply(event: ProviderEvent): EvidenceDecision {
    // The money and lifecycle fields are explicitly projected. Raw payloads, headers
    // and adapter metadata are excluded from retained evidence and returned results.
    const content = JSON.stringify([
      event.reference,
      event.money.currency,
      event.money.minorUnits,
      event.state,
      event.revision,
    ]);
    const prior = this.events.get(event.eventId);
    if (prior !== undefined)
      return prior === content ? 'duplicate' : 'event_conflict';
    this.events.set(event.eventId, content);

    const transaction = this.transactions.get(event.reference);
    if (!transaction) return 'unknown_reference';
    if (transaction.mapping.expected.currency !== event.money.currency)
      return 'currency_mismatch';
    if (transaction.mapping.expected.minorUnits !== event.money.minorUnits)
      return 'amount_mismatch';

    if (event.revision === undefined) return 'reconciliation_required';
    if (
      event.state !== transaction.state &&
      allowedTransitions[transaction.state].length === 0 &&
      allowedTransitions[event.state].length === 0
    )
      return 'reconciliation_required';
    if (
      transaction.revision !== undefined &&
      event.revision <= transaction.revision
    ) {
      if (
        event.revision === transaction.revision &&
        event.state !== transaction.state
      ) {
        return 'reconciliation_required';
      }
      return 'stale_event';
    }
    if (
      event.state !== transaction.state &&
      !allowedTransitions[transaction.state].includes(event.state)
    ) {
      return 'reconciliation_required';
    }

    transaction.state = event.state;
    transaction.revision = event.revision;
    return 'accepted';
  }
}
