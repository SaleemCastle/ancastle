import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { Invoice } from '@ancastle/types';
import type { createWebAuthFixture } from '../../api/test/web-auth-fixture.js';

const apiOrigin = process.env.ANCASTLE_E2E_API_ORIGIN ?? 'http://127.0.0.1:4310';

type Account = Awaited<ReturnType<typeof createWebAuthFixture>>;

export async function signIn(page: Page, account: Account) {
    await page.goto('/login');
    await page.getByLabel('Email', { exact: true }).fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(account.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
}

export async function organizationApi(
    request: APIRequestContext,
    account: Account,
    organization = account.organizationId,
) {
    const login = await request.post(apiOrigin + '/api/auth/login', {
        data: { email: account.email, password: account.password },
    });
    expect(login.ok()).toBe(true);
    const headers = { Authorization: 'Bearer ' + (await login.json()).accessToken };
    const base = apiOrigin + '/api/organizations/' + organization + '/';
    return {
        get: (path: string) => request.get(base + path, { headers }),
        post: (path: string, data: object, key = randomUUID()) =>
            request.post(base + path, { headers: { ...headers, 'Idempotency-Key': key }, data }),
        create: async <T>(path: string, data: object) => {
            const response = await request.post(base + path, {
                headers: { ...headers, 'Idempotency-Key': randomUUID() },
                data,
            });
            expect(response.ok(), await response.text()).toBe(true);
            return (await response.json()).data as T;
        },
    };
}

export async function invoiceSource(
    api: Awaited<ReturnType<typeof organizationApi>>,
    farmId: string,
    customerId: string,
) {
    const item = await api.create<{ id: string }>('inventory-items', {
        name: 'Pumpkins',
        category: 'PRODUCE',
        unit: 'KG',
    });
    const product = await api.create<{ id: string }>('sales-products', {
        name: 'Pumpkins',
        kind: 'PRODUCE',
        inventoryItemId: item.id,
        expectedInventoryUnit: 'KG',
    });
    await api.create(`farms/${farmId}/inventory/movements`, {
        inventoryItemId: item.id,
        expectedInventoryUnit: 'KG',
        quantity: '5',
        reason: 'RECEIPT',
        occurredAt: new Date().toISOString(),
    });
    return async (unitPrice: string, invoiceCustomerId = customerId) => {
        const order = await api.create<{ id: string; version: number }>('orders', {
            customerId: invoiceCustomerId,
            currency: 'JMD',
            terms: { saleType: 'CASH', creditTermDays: null },
            lines: [
                {
                    productId: product.id,
                    expectedProduct: { kind: 'PRODUCE', unit: 'KG', inventoryItemId: item.id },
                    quantity: '1',
                    unitPrice,
                },
            ],
        });
        const confirmed = await api.create<{ version: number; lines: { id: string }[] }>(
            `orders/${order.id}/confirm`,
            {
                expectedOrderVersion: order.version,
            },
        );
        const posted = await api.create<{ fulfilment: { id: string } }>(
            `farms/${farmId}/orders/${order.id}/fulfilments`,
            {
                expectedOrderVersion: confirmed.version,
                occurredAt: new Date().toISOString(),
                allocations: [
                    {
                        orderLineId: confirmed.lines[0]!.id,
                        kind: 'PRODUCE',
                        inventoryItemId: item.id,
                        quantity: '1',
                    },
                ],
            },
        );
        return api.create<Invoice>(`invoices/fulfilments/${posted.fulfilment.id}/issue`, {});
    };
}
