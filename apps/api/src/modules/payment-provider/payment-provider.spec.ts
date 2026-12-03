import { describe, expect, it, vi } from 'vitest';
import {
  mockJmd,
  mockProvider,
} from '../../../test/fixtures/mock-payment-provider.js';
import type {
  ExternalPaymentState,
  PaymentProviderAdapter,
  ProviderEvent,
} from './payment-provider.contract.js';
import { ProviderEvidence } from './provider-evidence.js';
import { fromMinorUnits, toMinorUnits } from './provider-money.js';

const now = 1_800_000_000;
const money = { currency: 'JMD', minorUnits: '1250' };
const reference = 'mock_payment-a';
const scope = {
  provider: 'mock',
  environment: 'sandbox',
  accountId: 'account-a',
} as const;
const mapping = {
  scope,
  reference,
  organizationId: 'org-a',
  customerId: 'customer-a',
  target: { kind: 'invoice', id: 'invoice-a' } as const,
  expected: money,
};

function fixture() {
  const mock = mockProvider(scope, 'fixture-signing-key', () => now);
  const evidence = new ProviderEvidence(mock.adapter, [mapping], true);
  function event(
    state: ExternalPaymentState = 'SUCCESSFUL',
    fields: Record<string, unknown> = {},
  ) {
    return Buffer.from(
      JSON.stringify({
        type: 'transaction.updated',
        eventId: 'evt_one',
        reference,
        money,
        state,
        revision: 1,
        ...fields,
      }),
    );
  }
  return { ...mock, evidence, event };
}

describe('payment provider contract', () => {
  it('reports capabilities and gives concurrent session retries the same reference', async () => {
    const { adapter } = mockProvider(scope, 'fixture-signing-key', () => now, [
      { reference: 'mock_pending', money, state: 'PENDING' },
      { reference: 'mock_failed', money, state: 'FAILED' },
      { reference: 'mock_success', money, state: 'SUCCESSFUL' },
    ]);
    const {
      createSession,
      retrieveStatus,
      currencies,
      paymentMethods,
      retrieveReconciliation,
    } = adapter.capabilities;
    const input = { requestId: 'payment-a', money, method: 'mock-card' };
    const first = await createSession!(input);
    expect(
      await Promise.all([createSession!(input), createSession!(input)]),
    ).toEqual([first, first]);
    expect(first).toEqual({
      transaction: { reference, money, state: 'INITIATED' },
    });
    expect(await retrieveStatus!(reference)).toEqual(first.transaction);
    expect(await retrieveStatus!('otherpayment-a')).toBeUndefined();
    expect(await retrieveStatus!('mock_pending')).toMatchObject({
      state: 'PENDING',
    });
    expect(await retrieveStatus!('mock_failed')).toMatchObject({
      state: 'FAILED',
    });
    expect(await retrieveStatus!('mock_success')).toMatchObject({
      state: 'SUCCESSFUL',
    });
    await expect(
      createSession!({ ...input, money: { ...money, minorUnits: '1251' } }),
    ).rejects.toThrow('idempotency conflict');
    await expect(
      createSession!({ ...input, method: 'unsupported' }),
    ).rejects.toThrow('Unsupported mock session input');
    expect(await currencies!()).toEqual([mockJmd]);
    expect(await paymentMethods!('JMD')).toEqual(['mock-card']);
    expect(await paymentMethods!('USD')).toEqual([]);
    expect(retrieveReconciliation).toBeUndefined();
    expect(() =>
      mockProvider(
        { ...scope, environment: 'production' },
        'fixture-signing-key',
        () => now,
      ),
    ).toThrow('sandbox');
  });

  it('does not call the adapter when disabled and handles a missing webhook capability', async () => {
    const { adapter, sign, event } = fixture();
    const authenticate = vi.spyOn(
      adapter.capabilities.webhook!,
      'authenticate',
    );
    const disabled = new ProviderEvidence(adapter, [mapping]);
    const delivery = sign(event());
    expect(await disabled.receive(delivery)).toBe('disabled');
    expect(authenticate).not.toHaveBeenCalled();
    expect(disabled.status('org-a', reference)).toBe('INITIATED');
    const unsupported = new ProviderEvidence(
      { scope, capabilities: {} },
      [mapping],
      true,
    );
    expect(await unsupported.receive(delivery)).toBe('unsupported');
  });

  it('authenticates raw bytes before normalizing and rejects missing, forged, stale and future signatures', async () => {
    const { adapter, evidence, sign, event } = fixture();
    const normalize = vi.spyOn(adapter.capabilities.webhook!, 'normalize');
    const raw = event();
    const good = sign(raw);
    expect(await evidence.receive({ rawBody: raw, headers: {} })).toBe(
      'invalid_signature',
    );
    expect(
      await evidence.receive({
        ...good,
        rawBody: Buffer.concat([raw, Buffer.from(' ')]),
      }),
    ).toBe('invalid_signature');
    expect(await evidence.receive(sign(raw, now - 301))).toBe(
      'stale_signature',
    );
    expect(await evidence.receive(sign(raw, now + 301))).toBe(
      'stale_signature',
    );
    expect(normalize).not.toHaveBeenCalled();
    expect(evidence.status('org-a', reference)).toBe('INITIATED');
    expect(await evidence.receive(sign(Buffer.from('{')))).toBe('malformed');
    expect(
      await evidence.receive(sign(event('SUCCESSFUL', { revision: '1' }))),
    ).toBe('malformed');
    expect(
      await evidence.receive(
        sign(
          event('SUCCESSFUL', { money: { currency: 'JMD', minorUnits: 1250 } }),
        ),
      ),
    ).toBe('malformed');
  });

  it('rejects malformed signature headers and signed invalid timestamps before normalization', async () => {
    const { adapter, evidence, sign, event } = fixture();
    const normalize = vi.spyOn(adapter.capabilities.webhook!, 'normalize');
    const raw = event();
    const signed = sign(raw);
    for (const signature of [
      '',
      'abc',
      'X'.repeat(64),
      'a'.repeat(65),
      signed.headers['mock-signature'] + ',abc',
    ]) {
      expect(
        await evidence.receive({
          ...signed,
          headers: { ...signed.headers, 'mock-signature': signature },
        }),
      ).toBe('invalid_signature');
    }
    for (const timestamp of [
      '',
      '0',
      '0' + now,
      now + '.0',
      '1e9',
      -1,
      NaN,
      Infinity,
    ]) {
      expect(await evidence.receive(sign(raw, timestamp))).toBe(
        'invalid_signature',
      );
    }
    expect(
      await evidence.receive({
        ...signed,
        headers: { 'mock-signature': signed.headers['mock-signature'] },
      }),
    ).toBe('invalid_signature');
    expect(normalize).not.toHaveBeenCalled();
    expect(evidence.status('org-a', reference)).toBe('INITIATED');
    const invalidClock = mockProvider(scope, 'fixture-signing-key', () => NaN);
    const isolated = new ProviderEvidence(
      invalidClock.adapter,
      [mapping],
      true,
    );
    expect(await isolated.receive(invalidClock.sign(raw, now))).toBe(
      'invalid_signature',
    );
    expect(await evidence.receive(sign(raw, now - 300))).toBe('accepted');
    expect(await evidence.receive(sign(raw, now + 300))).toBe('duplicate');
  });

  it('rejects unsupported mock event types and invalid wire bodies without claiming their event ID', async () => {
    const { evidence, sign, event } = fixture();
    expect(
      await evidence.receive(sign(event('SUCCESSFUL', { type: 'refund' }))),
    ).toBe('malformed');
    expect(
      await evidence.receive(sign(event('SUCCESSFUL', { type: undefined }))),
    ).toBe('malformed');
    expect(await evidence.receive(sign(Buffer.from([0xff])))).toBe('malformed');
    expect(await evidence.receive(sign(Buffer.alloc(4097)))).toBe('malformed');
    expect(evidence.status('org-a', reference)).toBe('INITIATED');
    expect(await evidence.receive(sign(event()))).toBe('accepted');
  });

  it('fails closed for incomplete capabilities and adapter errors without leaking exception data', async () => {
    const { adapter, evidence, event, sign } = fixture();
    const delivery = sign(event());
    const webhook = adapter.capabilities.webhook!;
    const authenticate = vi.spyOn(webhook, 'authenticate');
    const incomplete = { authenticate: webhook.authenticate } as typeof webhook;
    const incompleteAdapter: PaymentProviderAdapter = {
      scope,
      capabilities: { webhook: incomplete },
    };
    expect(
      await new ProviderEvidence(incompleteAdapter, [mapping], true).receive(
        delivery,
      ),
    ).toBe('unsupported');
    expect(authenticate).not.toHaveBeenCalled();
    authenticate.mockRejectedValueOnce(
      new Error('fixture private key and signature'),
    );
    expect(await evidence.receive(delivery)).toBe('adapter_error');
    const normalize = vi
      .spyOn(webhook, 'normalize')
      .mockImplementationOnce(() => {
        throw new Error('fixture raw card data');
      });
    expect(await evidence.receive(delivery)).toBe('adapter_error');
    expect(normalize).toHaveBeenCalledTimes(1);
    expect(evidence.status('org-a', reference)).toBe('INITIATED');
    expect(await evidence.receive(delivery)).toBe('accepted');
  });

  it('validates normalized evidence at runtime before storing identity or applying a state', async () => {
    const { adapter, evidence, event, sign } = fixture();
    const normalize = vi.spyOn(adapter.capabilities.webhook!, 'normalize');
    const delivery = sign(event());
    const good = {
      eventId: 'evt_one',
      reference,
      money,
      state: 'SUCCESSFUL',
      revision: 1,
    };
    for (const fields of [
      { state: 'REFUNDED' },
      { revision: Number.MAX_SAFE_INTEGER + 1 },
      { revision: Infinity },
      { revision: 0 },
      { eventId: '' },
      { money: { currency: 'JMD', minorUnits: '00' } },
    ]) {
      normalize.mockReturnValueOnce({ ...good, ...fields } as ProviderEvent);
      expect(await evidence.receive(delivery)).toBe('malformed');
    }
    expect(evidence.status('org-a', reference)).toBe('INITIATED');
    expect(await evidence.receive(delivery)).toBe('accepted');
  });

  it('deduplicates simultaneous deliveries and rejects conflicting reuse of an event ID', async () => {
    const { evidence, sign, event } = fixture();
    const raw = event();
    expect(
      await Promise.all([
        evidence.receive(sign(raw)),
        evidence.receive(sign(raw, now - 1)),
      ]),
    ).toEqual(['accepted', 'duplicate']);
    expect(await evidence.receive(sign(event('FAILED')))).toBe(
      'event_conflict',
    );
    expect(await evidence.receive(sign(raw))).toBe('duplicate');
    expect(evidence.status('org-a', reference)).toBe('SUCCESSFUL');
  });

  it('orders revisions and leaves ambiguous or contradictory transitions for reconciliation', async () => {
    const { evidence, sign, event } = fixture();
    const send = (
      state: ExternalPaymentState,
      eventId: string,
      revision?: number,
    ) => evidence.receive(sign(event(state, { eventId, revision })));
    expect(await send('PENDING', 'evt_pending', 2)).toBe('accepted');
    expect(evidence.status('org-a', reference)).toBe('PENDING');
    expect(await send('SUCCESSFUL', 'evt_unordered')).toBe(
      'reconciliation_required',
    );
    expect(await send('SUCCESSFUL', 'evt_success', 3)).toBe('accepted');
    expect(await send('PENDING', 'evt_old', 1)).toBe('stale_event');
    expect(await send('FAILED', 'evt_same-revision', 3)).toBe(
      'reconciliation_required',
    );
    expect(await send('FAILED', 'evt_conflict', 4)).toBe(
      'reconciliation_required',
    );
    expect(evidence.status('org-a', reference)).toBe('SUCCESSFUL');
  });

  it.each(['FAILED', 'EXPIRED', 'CANCELLED'] as const)(
    'records %s and holds a later success for review',
    async (state) => {
      const { evidence, sign, event } = fixture();
      expect(await evidence.receive(sign(event(state)))).toBe('accepted');
      expect(
        await evidence.receive(
          sign(event('SUCCESSFUL', { eventId: 'evt_late', revision: 2 })),
        ),
      ).toBe('reconciliation_required');
      expect(evidence.status('org-a', reference)).toBe(state);
    },
  );

  it('routes older contradictory terminal evidence to reconciliation without regressing success', async () => {
    const { evidence, sign, event } = fixture();
    expect(
      await evidence.receive(sign(event('SUCCESSFUL', { revision: 9 }))),
    ).toBe('accepted');
    for (const [index, state] of (
      ['FAILED', 'CANCELLED', 'EXPIRED'] as const
    ).entries()) {
      expect(
        await evidence.receive(
          sign(event(state, { eventId: 'evt_conflict-' + index, revision: 8 })),
        ),
      ).toBe('reconciliation_required');
    }
    expect(evidence.status('org-a', reference)).toBe('SUCCESSFUL');
  });

  it('rejects missing mapping identifiers and invalid expected amounts at registration', () => {
    const { adapter } = fixture();
    for (const candidate of [
      { ...mapping, organizationId: '' },
      { ...mapping, customerId: '' },
      { ...mapping, target: { ...mapping.target, id: '' } },
      { ...mapping, reference: '' },
      { ...mapping, expected: { ...money, minorUnits: '0' } },
      { ...mapping, expected: { ...money, currency: 'jmd' } },
    ]) {
      expect(() => new ProviderEvidence(adapter, [candidate], true)).toThrow(
        'Invalid provider transaction mapping',
      );
    }
  });

  it('keeps the mock merchant scope stable and rejects ambiguous pre-seeded transaction references', async () => {
    const configuredScope = { ...scope, accountId: String(scope.accountId) };
    const snapshot = { reference, money, state: 'SUCCESSFUL' } as const;
    const mock = mockProvider(
      configuredScope,
      'fixture-signing-key',
      () => now,
      [snapshot],
    );
    const evidence = new ProviderEvidence(mock.adapter, [mapping], true);
    configuredScope.accountId = 'changed';
    expect(mock.adapter.scope).toEqual(scope);
    const wrongTenant = mockProvider(
      configuredScope,
      'fixture-signing-key',
      () => now,
    );
    const { event } = fixture();
    expect(await evidence.receive(wrongTenant.sign(event()))).toBe(
      'invalid_signature',
    );
    expect(await evidence.receive(mock.sign(event()))).toBe('accepted');
    expect(() =>
      mockProvider(scope, 'fixture-signing-key', () => now, [
        snapshot,
        snapshot,
      ]),
    ).toThrow('Duplicate mock transaction snapshot');
    await expect(
      mock.adapter.capabilities.createSession!({
        requestId: 'payment-a',
        money,
        method: 'mock-card',
      }),
    ).rejects.toThrow('already bound');
    expect(await mock.adapter.capabilities.retrieveStatus!(reference)).toEqual(
      snapshot,
    );
  });

  it('does not permit a payload to access a transaction mapped to a different organization', async () => {
    const { evidence, sign, event } = fixture();
    expect(
      await evidence.receive(
        sign(
          event('SUCCESSFUL', {
            organizationId: 'org-a',
            reference: 'mock_payment-b',
          }),
        ),
      ),
    ).toBe('unknown_reference');
    expect(evidence.status('org-b', reference)).toBeUndefined();
    expect(evidence.status('org-a', reference)).toBe('INITIATED');
  });

  it('rejects unknown references and exact amount or currency discrepancies', async () => {
    const { evidence, sign, event } = fixture();
    expect(
      await evidence.receive(
        sign(event('SUCCESSFUL', { reference: 'mock_unknown' })),
      ),
    ).toBe('unknown_reference');
    expect(
      await evidence.receive(
        sign(
          event('SUCCESSFUL', {
            eventId: 'evt_amount',
            money: { ...money, minorUnits: '1249' },
          }),
        ),
      ),
    ).toBe('amount_mismatch');
    expect(
      await evidence.receive(
        sign(
          event('SUCCESSFUL', {
            eventId: 'evt_currency',
            money: { ...money, currency: 'USD' },
          }),
        ),
      ),
    ).toBe('currency_mismatch');
    expect(evidence.status('org-a', reference)).toBe('INITIATED');
  });

  it('scopes references by trusted account and ignores injected organization IDs and sensitive fields', async () => {
    const { adapter, evidence, sign, event } = fixture();
    const other = mockProvider(
      { ...scope, accountId: 'account-b' },
      'fixture-signing-key',
      () => now,
    );
    const raw = event('SUCCESSFUL', {
      organizationId: 'org-b',
      card: 'sensitive-card',
      cvv: 'sensitive-cvv',
      credentials: { apiKey: 'sensitive-credential' },
      signingSecret: 'sensitive-secret',
      headers: { authorization: 'sensitive-authorization' },
      customer: { name: 'sensitive-customer' },
      raw: 'sensitive-provider-payload',
      money: { ...money, name: 'sensitive-name' },
    });
    const otherEvidence = new ProviderEvidence(
      other.adapter,
      [{ ...mapping, scope: other.adapter.scope, organizationId: 'org-b' }],
      true,
    );
    expect(() => new ProviderEvidence(other.adapter, [mapping], true)).toThrow(
      'Provider transaction mapping has a different scope',
    );
    expect(await otherEvidence.receive(sign(raw))).toBe('invalid_signature');
    expect(otherEvidence.status('org-b', reference)).toBe('INITIATED');
    expect(
      adapter.capabilities.webhook!.normalize(JSON.parse(raw.toString())),
    ).toEqual({
      eventId: 'evt_one',
      reference,
      money,
      state: 'SUCCESSFUL',
      revision: 1,
    });
    expect(await evidence.receive(sign(raw))).toBe('accepted');
    expect(await evidence.receive(sign(event()))).toBe('duplicate');
    expect(evidence.status('org-b', reference)).toBeUndefined();
    expect(evidence.status('org-a', reference)).toBe('SUCCESSFUL');
    expect(await otherEvidence.receive(other.sign(event('FAILED')))).toBe(
      'accepted',
    );
    expect(otherEvidence.status('org-b', reference)).toBe('FAILED');
    expect(evidence.status('org-a', reference)).toBe('SUCCESSFUL');
    expect(
      () =>
        new ProviderEvidence(adapter, [
          mapping,
          { ...mapping, organizationId: 'org-b' },
        ]),
    ).toThrow('Duplicate provider transaction mapping');
  });
});

describe('provider monetary precision', () => {
  it('enforces currency and operation limits on mock session creation', async () => {
    const createSession = fixture().adapter.capabilities.createSession!;
    const input = { requestId: 'payment-a', money, method: 'mock-card' };
    await expect(
      createSession({ ...input, money: { ...money, currency: 'USD' } }),
    ).rejects.toThrow('Unsupported mock session input');
    for (const minorUnits of [
      '0',
      '-1',
      '+1',
      '1e4',
      '1.25',
      '1000000000000',
    ]) {
      await expect(
        createSession({ ...input, money: { ...money, minorUnits } }),
      ).rejects.toThrow(RangeError);
    }
    const maximum = mockJmd.maximumMinorUnits;
    expect(toMinorUnits('9999999999.99', mockJmd)).toBe(maximum);
    expect(fromMinorUnits(maximum, mockJmd)).toBe('9999999999.99');
    expect(
      (
        await createSession({
          ...input,
          money: { ...money, minorUnits: maximum },
        })
      ).transaction.money.minorUnits,
    ).toBe(maximum);
  });

  it('round-trips JMD cents across the full ledger capacity with suitably wide limits', () => {
    const wide = { ...mockJmd, maximumMinorUnits: '9'.repeat(34) };
    const maximum = '9'.repeat(32) + '.99';
    expect(toMinorUnits(maximum, wide)).toBe('9'.repeat(34));
    expect(fromMinorUnits('9'.repeat(34), wide)).toBe(maximum);
    expect(toMinorUnits('0.01', mockJmd)).toBe('1');
    expect(fromMinorUnits('1', mockJmd)).toBe('0.01');
    expect(toMinorUnits('12.5', mockJmd)).toBe('1250');
  });

  it('uses the declared exponent and rejects unsupported precision, syntax and limits', () => {
    const wholeUnits = {
      ...mockJmd,
      currency: 'JPY',
      scale: 0,
      minimumMinorUnits: '2',
    };
    expect(fromMinorUnits(toMinorUnits('12', wholeUnits), wholeUnits)).toBe(
      '12',
    );
    const wideWholeUnits = { ...wholeUnits, maximumMinorUnits: '9'.repeat(34) };
    expect(
      toMinorUnits(
        fromMinorUnits('9'.repeat(34), wideWholeUnits),
        wideWholeUnits,
      ),
    ).toBe('9'.repeat(34));
    expect(() => toMinorUnits('1', wholeUnits)).toThrow(
      'outside provider limits',
    );
    expect(() => toMinorUnits('12.0', wholeUnits)).toThrow('precision');
    for (const value of [
      '12.000',
      '1e1',
      ' 1',
      '1\n',
      '01.23',
      '-1',
      '0.00',
      '10000000000.00',
    ]) {
      expect(() => toMinorUnits(value, mockJmd)).toThrow(RangeError);
    }
    expect(() => fromMinorUnits('01', mockJmd)).toThrow(RangeError);
    const numericInput = 12 as unknown as string;
    expect(() => toMinorUnits(numericInput, mockJmd)).toThrow(RangeError);
    expect(() => fromMinorUnits(numericInput, wholeUnits)).toThrow(RangeError);
    expect(() => fromMinorUnits('1\n', mockJmd)).toThrow(RangeError);
    expect(() => fromMinorUnits('1000000000000', mockJmd)).toThrow(RangeError);
    expect(() => toMinorUnits('12', { ...mockJmd, scale: -1 })).toThrow(
      'Invalid provider currency rules',
    );
    expect(() => toMinorUnits('12', { ...mockJmd, currency: 'jmd' })).toThrow(
      'Invalid provider currency rules',
    );
  });
});
