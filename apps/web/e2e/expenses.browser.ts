import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { organizationApi, signIn } from './finance-fixtures';
import {
    closeWebAuthDatabase,
    createWebAuthFixture,
    webAuthPrisma,
} from '../../api/test/web-auth-fixture.js';

test.afterEach(async () => {
    await closeWebAuthDatabase();
});

test('creates a category, records farm and shared costs, and reconciles the summary', async ({
    page,
    request,
}) => {
    test.setTimeout(100_000);
    const owner = await createWebAuthFixture();
    const farm = await owner.addFarm('Expense Workflow Farm', 'EXP-WORKFLOW');
    const api = await organizationApi(request, owner);
    const clientErrors: string[] = [];
    page.on('pageerror', (error) => clientErrors.push(error.message));
    const occurredOn = '2026-12-01';
    const categoryName = 'Browser ' + randomUUID().slice(0, 8);

    await signIn(page, owner);
    const organization = owner.organizationId;
    await page.goto('/app/expense-categories?organization=' + organization);
    await page.getByLabel('Category name', { exact: true }).fill(categoryName);
    await page.getByRole('button', { name: 'Add category', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Expense category created.');
    await page.reload();
    await expect(page.getByLabel('Name for ' + categoryName)).toHaveValue(categoryName);

    const categoriesResponse = await api.get('expense-categories');
    expect(categoriesResponse.ok()).toBe(true);
    const categories = (await categoriesResponse.json()).data as {
        id: string;
        name: string;
        isActive: boolean;
    }[];
    const category = categories.find((item) => item.name === categoryName);
    expect(category).toMatchObject({ name: categoryName, isActive: true });

    async function createAndPostExpense(input: {
        description: string;
        amount: string;
        scope: 'FARM' | 'SHARED_UNALLOCATED';
    }) {
        await page.goto('/app/expenses/new?organization=' + organization);
        const categorySelect = page.locator('select[name="categoryId"]');
        try {
            await expect(categorySelect).toBeVisible({ timeout: 30_000 });
        } catch {
            const pageText = await page
                .locator('body')
                .innerText()
                .catch(() => '');
            throw new Error(
                `Expense form did not render at ${page.url()}: ${pageText.slice(0, 800)}`,
            );
        }
        await categorySelect.selectOption(category!.id);
        await page.getByLabel('Date incurred', { exact: true }).fill(occurredOn);
        await page.getByLabel('Description', { exact: true }).fill(input.description);
        await page.locator('input[name="amount"]').fill(input.amount);
        await page.locator('select[name="scope"]').selectOption(input.scope);
        if (input.scope === 'FARM')
            await page.locator('select[name="farmId"]').selectOption(farm.id);
        const formState = await page
            .locator('form:has(select[name="categoryId"])')
            .evaluate((form: HTMLFormElement) => {
                const controls = Array.from(form.elements).filter(
                    (
                        control,
                    ): control is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
                        control instanceof HTMLInputElement ||
                        control instanceof HTMLSelectElement ||
                        control instanceof HTMLTextAreaElement,
                );
                return {
                    valid: form.checkValidity(),
                    invalid: controls
                        .filter((control) => !control.checkValidity())
                        .map((control) => ({
                            name: control.name,
                            message: control.validationMessage,
                        })),
                };
            });
        expect(formState, JSON.stringify(formState)).toMatchObject({ valid: true, invalid: [] });
        const actionResponse = page.waitForResponse(
            (response) =>
                response.request().method() === 'POST' &&
                'next-action' in response.request().headers(),
            { timeout: 20_000 },
        );
        await page.getByRole('button', { name: 'Create draft', exact: true }).click();
        const response = await actionResponse;
        expect(response.ok(), `Expense server action returned HTTP ${response.status()}`).toBe(
            true,
        );
        try {
            await expect(page.getByRole('status')).toContainText('Expense draft created.', {
                timeout: 15_000,
            });
        } catch {
            const alert = await page
                .getByRole('alert')
                .innerText()
                .catch(() => 'No user-facing error was rendered');
            const body = await page
                .locator('body')
                .innerText()
                .catch(() => 'Page content unavailable');
            const controls = await page
                .locator('form:has(select[name="categoryId"])')
                .evaluate((form: HTMLFormElement) =>
                    Array.from(form.elements)
                        .filter(
                            (control): control is HTMLInputElement | HTMLSelectElement =>
                                control instanceof HTMLInputElement ||
                                control instanceof HTMLSelectElement,
                        )
                        .map((control) => ({ name: control.name, value: control.value })),
                );
            throw new Error(
                `Expense draft creation failed at ${page.url()}: ${alert}; button: ${await page
                    .getByRole('button', { name: /create draft|saving/i })
                    .innerText()
                    .catch(
                        () => 'button unavailable',
                    )}; errors: ${clientErrors.join(' | ') || 'none'}; controls: ${JSON.stringify(controls)}; page: ${body.slice(0, 800)}`,
            );
        }
        await page.getByRole('link', { name: 'Open expense', exact: true }).click();
        await expect(page.getByRole('heading', { name: input.description })).toBeVisible();
        await page.getByRole('checkbox').check();
        await page.getByRole('button', { name: 'Post expense', exact: true }).click();
        await expect(page.getByRole('status')).toContainText('Expense posted.');
        return new URL(page.url()).pathname.split('/').at(-1)!;
    }

    const farmExpenseId = await createAndPostExpense({
        description: 'Farm fuel purchase',
        amount: '125.25',
        scope: 'FARM',
    });
    const sharedExpenseId = await createAndPostExpense({
        description: 'Shared office supplies',
        amount: '9.50',
        scope: 'SHARED_UNALLOCATED',
    });

    const persisted = await webAuthPrisma().expense.findMany({
        where: { organizationId: organization, id: { in: [farmExpenseId, sharedExpenseId] } },
        orderBy: { description: 'asc' },
    });
    expect(persisted).toHaveLength(2);
    expect(persisted).toEqual(
        expect.arrayContaining([
            expect.objectContaining({
                id: farmExpenseId,
                attribution: 'FARM',
                farmId: farm.id,
                status: 'POSTED',
            }),
            expect.objectContaining({
                id: sharedExpenseId,
                attribution: 'SHARED_UNALLOCATED',
                farmId: null,
                status: 'POSTED',
            }),
        ]),
    );
    expect(persisted.find((item) => item.id === farmExpenseId)!.amount.toString()).toBe('125.25');
    expect(persisted.find((item) => item.id === sharedExpenseId)!.amount.toString()).toBe('9.5');

    const summaryResponse = await api.get(
        'expenses/summary?occurredFrom=' + occurredOn + '&occurredTo=' + occurredOn,
    );
    expect(summaryResponse.ok()).toBe(true);
    const summary = (await summaryResponse.json()).data;
    expect(summary).toMatchObject({
        totalPosted: '134.75',
        farmAttributedTotal: '125.25',
        sharedUnallocatedTotal: '9.50',
    });

    await page.goto(
        '/app/expenses/summary?organization=' +
            organization +
            '&occurredFrom=' +
            occurredOn +
            '&occurredTo=' +
            occurredOn,
    );
    const totals = page.getByRole('region', { name: 'Posted cost totals' });
    await expect(totals).toContainText('JMD 134.75');
    await expect(totals).toContainText('JMD 125.25');
    await expect(totals).toContainText('JMD 9.50');
    await expect(page.getByRole('heading', { name: 'Farm attributed costs' })).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Expense Workflow Farm');
});
