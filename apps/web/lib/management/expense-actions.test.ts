import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
    origin: 'https://farms.example.com' as string | null,
    context: vi.fn(),
    api: vi.fn(),
    revalidate: vi.fn(),
}));

vi.mock('next/headers', () => ({
    headers: async () => (fake.origin ? new Headers({ origin: fake.origin }) : new Headers()),
}));
vi.mock('next/navigation', () => ({ unstable_rethrow: () => undefined }));
vi.mock('next/cache', () => ({ revalidatePath: fake.revalidate }));
vi.mock('@/lib/application/current-context', () => ({ requireApplicationContext: fake.context }));
vi.mock('@/lib/management/api', async (original) => ({
    ...(await original<typeof import('./api')>()),
    managementApi: fake.api,
}));

import {
    createExpenseAction,
    postExpenseAction,
    recordExpensePaymentAction,
    reverseExpensePaymentAction,
    updateDraftExpenseAction,
    voidExpenseAction,
} from '../../app/app/expenses/actions';
import {
    archiveExpenseCategoryAction,
    createExpenseCategoryAction,
} from '../../app/app/expense-categories/actions';

const organization = randomUUID();
const expense = randomUUID();
const event = randomUUID();
const category = randomUUID();
const farm = randomUUID();
const key = randomUUID();

function form(values: Record<string, string> = {}) {
    const result = new FormData();
    for (const [name, value] of Object.entries({
        organization,
        expenseId: expense,
        categoryId: category,
        occurredOn: '2026-12-06',
        amount: '1250.25',
        description: 'Feed delivery',
        reference: 'INV-24',
        supplierId: '',
        scope: 'FARM',
        farmId: farm,
        paymentDate: '2026-12-06',
        method: 'BANK TRANSFER',
        evidenceReference: 'BANK-REF-1',
        reason: 'Duplicate entry',
        eventId: event,
        idempotencyKey: key,
        name: ' Feed ',
        ...values,
    }))
        result.set(name, value);
    return result;
}

describe('Expense management server actions', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv('WEB_APP_URL', 'https://farms.example.com');
        fake.origin = 'https://farms.example.com';
        fake.context.mockResolvedValue({
            current: {
                organization: { id: organization },
                permissions: ['expense:read', 'expense:manage', 'expense-category:manage'],
            },
        });
        fake.api.mockResolvedValue({ data: { id: expense } });
    });
    afterEach(() => vi.unstubAllEnvs());

    it('creates an exact JMD draft using only the verified organization and supported fields', async () => {
        expect(
            await createExpenseAction(
                {},
                form({ organizationId: randomUUID(), actorUserId: randomUUID(), status: 'POSTED' }),
            ),
        ).toEqual({ success: 'Expense draft created.', resourceId: expense });
        expect(fake.context).toHaveBeenCalledWith({ organization });
        expect(fake.api).toHaveBeenCalledWith(
            `organizations/${organization}/expenses`,
            expect.anything(),
            {
                method: 'POST',
                headers: { 'Idempotency-Key': key },
                body: JSON.stringify({
                    categoryId: category,
                    occurredOn: '2026-12-06',
                    amount: '1250.25',
                    description: 'Feed delivery',
                    reference: 'INV-24',
                    attribution: { scope: 'FARM', farmId: farm },
                }),
            },
        );
    });

    it('updates drafts and keeps payment and lifecycle corrections on their dedicated endpoints', async () => {
        await updateDraftExpenseAction(
            {},
            form({ description: 'Updated feed delivery', reference: '' }),
        );
        expect(fake.api.mock.calls[0][0]).toBe(
            `organizations/${organization}/expenses/${expense}/draft`,
        );
        expect(JSON.parse(fake.api.mock.calls[0][2].body)).toMatchObject({
            description: 'Updated feed delivery',
            reference: null,
        });
        await postExpenseAction({}, form());
        expect(fake.api.mock.calls[1][0]).toBe(
            `organizations/${organization}/expenses/${expense}/post`,
        );
        expect(fake.api.mock.calls[1][2].body).toBe('{}');
        await voidExpenseAction({}, form());
        expect(fake.api.mock.calls[2][0]).toBe(
            `organizations/${organization}/expenses/${expense}/void`,
        );
        expect(fake.api.mock.calls[2][2].body).toBe(JSON.stringify({ reason: 'Duplicate entry' }));
    });

    it('records exact payment values and reverses by the event ID without changing a status directly', async () => {
        await recordExpensePaymentAction({}, form());
        expect(fake.api.mock.calls[0][0]).toBe(
            `organizations/${organization}/expenses/${expense}/payments`,
        );
        expect(fake.api.mock.calls[0][2].body).toBe(
            JSON.stringify({
                amount: '1250.25',
                paymentDate: '2026-12-06',
                method: 'BANK TRANSFER',
                evidenceReference: 'BANK-REF-1',
            }),
        );
        await reverseExpensePaymentAction({}, form());
        expect(fake.api.mock.calls[1][0]).toBe(
            `organizations/${organization}/expenses/${expense}/payment-events/${event}/reverse`,
        );
        expect(fake.api.mock.calls[1][2].body).toBe(JSON.stringify({ reason: 'Duplicate entry' }));
    });

    it('rejects malformed JMD and date inputs before making an API request', async () => {
        const result = await createExpenseAction({}, form({ amount: '1.005' }));
        expect(result.fields).toBeDefined();
        expect(fake.api).not.toHaveBeenCalled();
    });

    it('requires a verified organization permission and a same-origin form post', async () => {
        fake.context.mockResolvedValueOnce({
            current: { organization: { id: organization }, permissions: ['expense:read'] },
        });
        expect((await createExpenseAction({}, form())).error).toContain('permission');
        fake.origin = 'https://attacker.invalid';
        expect((await postExpenseAction({}, form())).error).toContain('verified');
        expect(fake.api).not.toHaveBeenCalled();
    });

    it('creates and archives categories through the category API with idempotency keys', async () => {
        await createExpenseCategoryAction({}, form());
        expect(fake.api.mock.calls[0][0]).toBe(`organizations/${organization}/expense-categories`);
        expect(fake.api.mock.calls[0][2].headers).toEqual({ 'Idempotency-Key': key });
        await archiveExpenseCategoryAction({}, form());
        expect(fake.api.mock.calls[1][0]).toBe(
            `organizations/${organization}/expense-categories/${category}/archive`,
        );
        expect(fake.api.mock.calls[1][2].body).toBe('{}');
    });
});
