import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { DeliveryRun } from '@ancastle/types';
import {
    closeWebAuthDatabase,
    createWebAuthFixture,
    webAuthPrisma,
} from '../../api/test/web-auth-fixture.js';
import { organizationApi, signIn } from './finance-fixtures';

test('schedules and partially hands over a delivery once through the real API', async ({
    page,
    request,
}) => {
    test.setTimeout(120_000);
    test.skip(
        process.env.ANCASTLE_E2E_SALES_FULFILMENT !== '1',
        'Delivery handover is enabled only for the disposable browser-test database.',
    );

    const account = await createWebAuthFixture();
    try {
        const farm = await account.addFarm('Delivery workflow farm', 'DELIVERY-WORKFLOW');
        const customer = await account.addCustomer('Delivery workflow customer', {
            address: '1 Browser Road',
        });
        const driver = await account.addMember({
            role: 'STAFF',
            displayName: 'Delivery workflow driver',
            farmIds: [farm.id],
        });
        const foreignOrganizationId = await account.addOrganization('Other delivery tenant');
        const foreignFarm = await account.addFarm('Other delivery farm', 'OTHER-DELIVERY', {
            organizationId: foreignOrganizationId,
        });
        const api = await organizationApi(request, account);

        const inventoryItem = await api.create<{ id: string }>('inventory-items', {
            name: 'Delivery workflow produce',
            category: 'PRODUCE',
            unit: 'KG',
        });
        const product = await api.create<{ id: string; code: string }>('sales-products', {
            name: 'Delivery workflow produce',
            kind: 'PRODUCE',
            inventoryItemId: inventoryItem.id,
            expectedInventoryUnit: 'KG',
        });
        await api.create(`farms/${farm.id}/inventory/movements`, {
            inventoryItemId: inventoryItem.id,
            expectedInventoryUnit: 'KG',
            quantity: '4',
            reason: 'RECEIPT',
            occurredAt: new Date().toISOString(),
        });
        const order = await api.create<{ id: string; version: number; lines: { id: string }[] }>(
            'orders',
            {
                customerId: customer.id,
                currency: 'JMD',
                terms: { saleType: 'CASH', creditTermDays: null },
                lines: [
                    {
                        productId: product.id,
                        expectedProduct: {
                            kind: 'PRODUCE',
                            unit: 'KG',
                            inventoryItemId: inventoryItem.id,
                        },
                        quantity: '4',
                        unitPrice: '25.00',
                    },
                ],
            },
        );
        await api.create(`orders/${order.id}/confirm`, {
            expectedOrderVersion: order.version,
        });
        await api.create('delivery-drivers', { userId: driver.id });

        const today = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Jamaica',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date());
        const tomorrow = new Date(`${today}T12:00:00.000Z`);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        const scheduledDate = tomorrow.toISOString().slice(0, 10);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        const rescheduledDate = tomorrow.toISOString().slice(0, 10);

        await signIn(page, account);
        await page.goto(
            `/app/delivery-runs?organization=${account.organizationId}&farm=${farm.id}`,
        );
        const composer = page.getByRole('region', { name: 'Create delivery run' });
        await composer.getByLabel('Search confirmed orders').fill(customer.name);
        await composer.getByRole('button', { name: 'Find orders' }).click();
        await expect(composer.getByText(customer.name, { exact: false })).toBeVisible();
        await composer.getByRole('button', { name: 'Add stop' }).click();
        const stopErrorLocator = composer.getByRole('alert');
        const stopDraft = composer.locator('fieldset');
        await expect
            .poll(
                async () => {
                    if (await stopErrorLocator.count())
                        return `error: ${await stopErrorLocator.textContent()}`;
                    return `${await stopDraft.count()} stop forms`;
                },
                { timeout: 10_000 },
            )
            .toBe('1 stop forms');
        await stopDraft.getByLabel('Method').selectOption('DELIVERY');
        await stopDraft.getByLabel('Delivery address').fill('1 Browser Road');
        await stopDraft.getByLabel('Delivery workflow produce scheduled quantity').fill('4');
        await composer.getByLabel('Scheduled date').fill(scheduledDate);
        await composer.getByRole('button', { name: 'Create run' }).click();
        const createError = composer.getByRole('alert');
        const createStatus = composer.getByRole('status');
        await expect
            .poll(
                async () => {
                    if (await createError.count())
                        return `error: ${await createError.textContent()}`;
                    if (await createStatus.count()) return await createStatus.textContent();
                    return 'Waiting for schedule result.';
                },
                { timeout: 10_000 },
            )
            .toBe('Delivery schedule updated.');

        const listedRuns = await api.get(`farms/${farm.id}/delivery-runs?page=1&pageSize=100`);
        expect(listedRuns.ok()).toBe(true);
        const runs = (await listedRuns.json()).data as DeliveryRun[];
        const run = runs.find((candidate) =>
            candidate.stops.some((stop) => stop.orderId === order.id),
        );
        expect(run).toBeDefined();
        if (!run) throw new Error('The scheduled run was not returned by the API.');
        expect(run.status).toBe('PLANNED');
        expect(run.stops[0]?.lines[0]?.deliveredQuantity).toBe('0');

        const runUrl = `/app/delivery-runs/${run.id}?organization=${account.organizationId}&farm=${farm.id}`;
        await page.goto(runUrl);
        await page.getByLabel('Available driver').selectOption(driver.id);
        await page.getByRole('button', { name: 'Save assignment' }).click();
        await expect(page.getByRole('status').last()).toContainText('Delivery schedule updated.');
        await page.reload();
        await expect(page.getByText('Assigned: Delivery workflow driver')).toBeVisible();

        await page.getByLabel('New delivery date').fill(rescheduledDate);
        await page.getByRole('button', { name: 'Reschedule' }).click();
        await expect(page.getByRole('status').last()).toContainText('Delivery schedule updated.');
        await page.reload();
        await expect(page.getByLabel('New delivery date')).toHaveValue(rescheduledDate);

        await page.getByRole('button', { name: 'Mark ready' }).click();
        await expect
            .poll(async () => {
                const response = await api.get(`farms/${farm.id}/delivery-runs/${run.id}`);
                if (!response.ok()) return `HTTP ${response.status()}`;
                return ((await response.json()).data as DeliveryRun).status;
            })
            .toBe('READY');
        await page.reload();
        await expect(page.getByRole('button', { name: 'Dispatch run' })).toBeVisible();

        const readyResponse = await api.get(`farms/${farm.id}/delivery-runs/${run.id}`);
        expect(readyResponse.ok()).toBe(true);
        const readyRun = (await readyResponse.json()).data as DeliveryRun;
        expect(readyRun.status).toBe('READY');

        const dispatchKey = randomUUID();
        const dispatchPath = `farms/${farm.id}/delivery-runs/${run.id}/dispatch`;
        const dispatchBody = { action: 'DISPATCH', expectedVersion: readyRun.version };
        const dispatch = await api.post(dispatchPath, dispatchBody, dispatchKey);
        const dispatchResult = await dispatch.json();
        expect(dispatch.status(), JSON.stringify(dispatchResult)).toBe(200);
        const dispatched = dispatchResult.data as DeliveryRun;
        const replay = await api.post(dispatchPath, dispatchBody, dispatchKey);
        expect(replay.status()).toBe(200);
        expect((await replay.json()).data).toMatchObject({
            id: run.id,
            version: dispatched.version,
        });
        expect(dispatched.status).toBe('IN_TRANSIT');

        const foreignApi = await organizationApi(request, account, foreignOrganizationId);
        const foreignRead = await foreignApi.get(`farms/${foreignFarm.id}/delivery-runs/${run.id}`);
        expect(foreignRead.status()).toBe(404);

        await page.reload();
        const handover = page
            .locator('form')
            .filter({ has: page.getByRole('heading', { name: 'Record customer handover' }) });
        await handover.getByLabel('Outcome').selectOption('PARTIAL');
        await handover.locator(`input[name="quantity-${order.lines[0]!.id}"]`).fill('1.25');
        await handover.getByLabel('Recipient response').selectOption('ACKNOWLEDGED');
        await handover
            .locator('textarea[name="reason"]')
            .fill('Customer accepted part of the order.');
        await handover.getByRole('button', { name: 'Record outcome' }).click();
        await expect
            .poll(async () => {
                const response = await api.get(`farms/${farm.id}/delivery-runs/${run.id}`);
                if (!response.ok()) return `HTTP ${response.status()}`;
                const persistedRun = (await response.json()).data as DeliveryRun;
                return persistedRun.stops[0]?.lines[0]?.deliveredQuantity;
            })
            .toBe('1.25');
        await page.reload();

        await expect(
            page.getByText('Recipient response: acknowledged', { exact: false }),
        ).toBeVisible();

        const runDetail = await api.get(`farms/${farm.id}/delivery-runs/${run.id}`);
        expect(runDetail.ok()).toBe(true);
        expect((await runDetail.json()).data).toMatchObject({
            status: 'PARTIALLY_COMPLETED',
            stops: [{ status: 'PARTIALLY_COMPLETED', lines: [{ deliveredQuantity: '1.25' }] }],
        });
        const events = await api.get(
            `farms/${farm.id}/delivery-runs/${run.id}/events?page=1&pageSize=100`,
        );
        expect(events.ok()).toBe(true);
        const runEvents = (await events.json()).data as Array<{
            action: string;
            stopId: string | null;
            recipientAcknowledgement: string | null;
        }>;
        expect(
            runEvents.filter((event) => event.action === 'DISPATCH' && event.stopId === null),
        ).toHaveLength(1);
        expect(
            runEvents.filter(
                (event) => event.action === 'DISPATCH' && event.stopId === run.stops[0]?.id,
            ),
        ).toHaveLength(1);
        expect(
            runEvents.filter(
                (event) => event.action === 'PARTIAL' && event.stopId === run.stops[0]?.id,
            ),
        ).toMatchObject([{ recipientAcknowledgement: 'ACKNOWLEDGED' }]);

        const prisma = webAuthPrisma();
        expect(
            await prisma.fulfilment.count({
                where: { organizationId: account.organizationId, orderId: order.id },
            }),
        ).toBe(1);
        expect(
            await prisma.inventoryMovement.count({
                where: {
                    organizationId: account.organizationId,
                    farmId: farm.id,
                    inventoryItemId: inventoryItem.id,
                    reason: 'ISSUE',
                },
            }),
        ).toBe(1);
        const fulfilmentLine = await prisma.fulfilmentLine.findFirstOrThrow({
            where: { organizationId: account.organizationId, orderId: order.id },
        });
        expect(fulfilmentLine.quantity.toString()).toBe('1.25');
        expect(
            await prisma.deliveryFulfilmentReference.count({
                where: { organizationId: account.organizationId, deliveryRunId: run.id },
            }),
        ).toBe(1);
        expect(
            await prisma.invoice.count({ where: { organizationId: account.organizationId } }),
        ).toBe(0);
        expect(
            await prisma.payment.count({ where: { organizationId: account.organizationId } }),
        ).toBe(0);
    } finally {
        await closeWebAuthDatabase();
    }
});
