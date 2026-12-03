export const externalPaymentStates = [
  'INITIATED',
  'PENDING',
  'SUCCESSFUL',
  'FAILED',
  'EXPIRED',
  'CANCELLED',
] as const;

export type ExternalPaymentState = (typeof externalPaymentStates)[number];

export interface ProviderScope {
  readonly provider: string;
  readonly environment: 'sandbox' | 'production';
  readonly accountId: string;
}

export interface ProviderMoney {
  readonly currency: string;
  /** Canonical unsigned integer in the provider's units, serialized as a string. */
  readonly minorUnits: string;
}

export interface CurrencyRules {
  readonly currency: string;
  readonly scale: number;
  readonly minimumMinorUnits: string;
  readonly maximumMinorUnits: string;
}

export interface ExternalTransaction {
  readonly reference: string;
  readonly money: ProviderMoney;
  readonly state: ExternalPaymentState;
}

export interface ProviderEvent extends ExternalTransaction {
  readonly eventId: string;
  /** Positive safe integer from a provider-guaranteed monotonic transaction revision. */
  readonly revision?: number;
}

export type EventAuthentication =
  | { readonly kind: 'authenticated'; readonly payload: unknown }
  | { readonly kind: 'invalid_signature' | 'stale_signature' | 'malformed' };

export interface WebhookDelivery {
  /** Exact immutable-by-caller bytes and headers for the duration of authentication. */
  readonly rawBody: Uint8Array;
  readonly headers: Readonly<Record<string, string | undefined>>;
}

export interface ReconciliationEntry {
  readonly reference: string;
  readonly gross: ProviderMoney;
  readonly fee?: ProviderMoney;
  readonly net?: ProviderMoney;
  readonly payoutReference?: string;
}

export interface PaymentProviderAdapter {
  /** Trusted, stable server configuration for one account and environment. */
  readonly scope: ProviderScope;
  /** An absent capability means the operation is unsupported. */
  readonly capabilities: {
    readonly createSession?: (input: {
      readonly requestId: string;
      readonly money: ProviderMoney;
      readonly method: string;
    }) => Promise<{
      readonly transaction: ExternalTransaction;
      readonly checkoutUrl?: string;
    }>;
    readonly retrieveStatus?: (
      reference: string,
    ) => Promise<ExternalTransaction | undefined>;
    readonly webhook?: {
      readonly authenticate: (
        delivery: WebhookDelivery,
      ) => Promise<EventAuthentication>;
      /** Map only supported event types and use opaque, non-sensitive identifiers. */
      readonly normalize: (payload: unknown) => ProviderEvent | undefined;
    };
    readonly retrieveReconciliation?: (
      reference: string,
    ) => Promise<readonly ReconciliationEntry[]>;
    readonly currencies?: () => Promise<readonly CurrencyRules[]>;
    readonly paymentMethods?: (currency: string) => Promise<readonly string[]>;
  };
}
