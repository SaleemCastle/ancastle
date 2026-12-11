import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ context: vi.fn(), api: vi.fn(), revalidate: vi.fn() }));
vi.mock('next/headers', () => ({
    headers: async () => new Headers({ origin: 'https://farms.example.com' }),
}));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: fake.revalidate }));
vi.mock('@/lib/application/current-context', () => ({ requireApplicationContext: fake.context }));
vi.mock('@/lib/management/api', async (original) => ({
    ...(await original<typeof import('./api')>()),
    managementApi: fake.api,
}));

import { recordDeliveryOutcomeAction } from '../../app/app/delivery-runs/actions';

const organization = randomUUID();
const farm = randomUUID();
const runId = randomUUID();
const stopId = randomUUID();
const orderLineId = randomUUID();
const key = randomUUID();
const path = `organizations/${organization}/farms/${farm}/delivery-runs/${runId}/stops/${stopId}/outcome`;

function form(values: Record<string, string> = {}) {
    const result = new FormData();
    for (const [name, value] of Object.entries({
        organization,
        farm,
        runId,
        stopId,
        idempotencyKey: key,
        expectedVersion: '4',
        action: 'PARTIAL',
        [`quantity-${orderLineId}`]: '2.500',
        [`unit-${orderLineId}`]: 'KG',
        recipientAcknowledgement: 'UNAVAILABLE',
        reason: 'Customer accepted the remaining items only.',
        ...values,
    }))
        result.set(name, value);
    return result;
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('WEB_APP_URL', 'https://farms.example.com');
    fake.context.mockResolvedValue({
        current: { organization: { id: organization }, permissions: ['delivery:execute'] },
        farm: { id: farm },
    });
    fake.api.mockResolvedValue({ data: { id: runId } });
});
afterEach(() => vi.unstubAllEnvs());

it('posts an exact partial outcome under verified farm context with an idempotency key', async () => {
    expect(await recordDeliveryOutcomeAction({}, form())).toEqual({
        success: 'Delivery outcome recorded.',
        resourceId: runId,
    });
    expect(fake.context).toHaveBeenCalledWith({ organization, farm });
    expect(fake.api).toHaveBeenCalledWith(path, expect.any(Object), {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: JSON.stringify({
            action: 'PARTIAL',
            expectedVersion: 4,
            deliveredLines: [{ orderLineId, quantity: '2.5', unit: 'KG' }],
            reason: 'Customer accepted the remaining items only.',
            recipientAcknowledgement: 'UNAVAILABLE',
        }),
    });
    expect(fake.revalidate).toHaveBeenCalledWith('/app/delivery-runs');
    expect(fake.revalidate).toHaveBeenCalledWith(`/app/delivery-runs/${runId}`);
});

it('requires delivery execution permission and rejects invalid outcome lines safely', async () => {
    fake.context.mockResolvedValue({
        current: { organization: { id: organization }, permissions: ['delivery-directory:read'] },
        farm: { id: farm },
    });
    expect((await recordDeliveryOutcomeAction({}, form())).error).toBeDefined();
    expect(fake.api).not.toHaveBeenCalled();

    fake.context.mockResolvedValue({
        current: { organization: { id: organization }, permissions: ['delivery:execute'] },
        farm: { id: farm },
    });
    const invalid = await recordDeliveryOutcomeAction(
        {},
        form({ [`quantity-${orderLineId}`]: '0' }),
    );
    expect(invalid.error).toBeDefined();
    expect(fake.api).not.toHaveBeenCalled();
});
