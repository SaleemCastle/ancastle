import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Payment } from '@ancastle/types';
import {
    receivableCustomerListResponseSchema,
    receivableSummarySchema,
} from '@ancastle/validation';
import { createWebAuthFixture, closeWebAuthDatabase } from '../../api/test/web-auth-fixture.js';
import { invoiceSource, organizationApi, signIn } from './finance-fixtures';
import { formatJmdAmount } from '../lib/management/finance';

const proxyOrigin = process.env.ANCASTLE_E2E_PROXY_ORIGIN ?? 'http://127.0.0.1:4311';
const jamaica = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Jamaica',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});
const dateInJamaica = (instant: string) => jamaica.format(new Date(instant));
function plusDays(date: string, days: number) {
    const midnight = new Date(date + 'T00:00:00.000Z');
    midnight.setUTCDate(midnight.getUTCDate() + days);
    return midnight.toISOString().slice(0, 10);
}
const screenshot = (name: string) =>
    resolve(process.cwd(), '../../docs/screenshots/m6-09-' + name + '.png');

test.afterEach(async () => {
    await closeWebAuthDatabase();
});

test('reconciles dashboard, customer aging and historical statements with the real API', async ({
    page,
    request,
}) => {
    test.setTimeout(120_000);
    test.skip(
        process.env.ANCASTLE_E2E_INVOICE_ISSUANCE !== '1' ||
            process.env.ANCASTLE_E2E_SALES_FULFILMENT !== '1',
        'Invoice fixtures require the runner to enable the disposable-database flags.',
    );
    const owner = await createWebAuthFixture();
    const farm = await owner.addFarm('Receivable Fixture Farm', 'AR-FARM');
    const alpha = await owner.addCustomer('Alpha Produce Market');
    const zulu = await owner.addCustomer('Zulu Farm Supplies');
    const cashOnly = await owner.addCustomer('Zuluzz Cash Only Customer');
    const api = await organizationApi(request, owner);
    const createAlphaInvoice = await invoiceSource(api, farm.id, alpha.id);
    const first = await createAlphaInvoice('30.0000');
    const second = await createAlphaInvoice('35.0000');
    await createAlphaInvoice('20.0000', zulu.id);

    async function verifiedPayment(amount: string, reference: string, customerId = alpha.id) {
        const payment = await api.create<Payment>('payments', {
            customerId,
            amount,
            method: 'CASH',
            cashReceiptNumber: reference,
        });
        return api.create<Payment>('payments/' + payment.id + '/verify', {});
    }
    const applied = await verifiedPayment('10.00', 'PRIVATE-EVIDENCE-RCPT');
    const allocated = await api.create<Payment>('payments/' + applied.id + '/allocations', {
        allocations: [{ invoiceId: first.id, amount: '10.00' }],
    });
    const allocationTime = allocated.allocations[0]!.createdAt;
    const reversed = await api.create<Payment>('payments/' + applied.id + '/reverse', {
        reason: 'Private reversal reason',
    });
    const reversalTime = reversed.allocations[0]!.reversedAt!;
    await verifiedPayment('99999999999999999999999999999999.99', 'PRIVATE-MAX');
    const finalPayment = await verifiedPayment('0.01', 'PRIVATE-CENT');
    await verifiedPayment('7.00', 'PRIVATE-CASH-ONLY', cashOnly.id);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page, owner);
    const base = '/app/receivables';
    const organization = owner.organizationId;
    const date = plusDays(first.dueAt, 31);
    const home = base + '?organization=' + organization + '&asOfDate=' + date + '&pageSize=1';
    const main = page.getByRole('main');
    await page.goto(home);
    await expect(main.getByRole('heading', { name: 'Receivables', exact: true })).toBeVisible();
    const summary = await (await api.get('receivables/summary?asOfDate=' + date)).json();
    const customerResponse = await api.get(
        'receivables/customers?page=1&pageSize=1&asOfDate=' + date,
    );
    const customerBody = await customerResponse.json();
    expect(
        customerResponse.ok() &&
            receivableCustomerListResponseSchema.safeParse(customerBody).success,
        JSON.stringify(customerBody),
    ).toBe(true);
    const customerOnlyCashResponse = await api.get(
        'receivables/customers?search=' + encodeURIComponent(cashOnly.name),
    );
    const customerOnlyCash = await customerOnlyCashResponse.json();
    expect(customerOnlyCash.data).toHaveLength(1);
    expect(customerOnlyCash.data[0]).toMatchObject({
        customerId: cashOnly.id,
        totalOutstanding: '0.00',
        unappliedCash: '7.00',
    });
    const filteredCashOnlyResponse = await api.get(
        'receivables/customers?search=' +
            encodeURIComponent(cashOnly.name) +
            '&outstandingOnly=true',
    );
    expect((await filteredCashOnlyResponse.json()).data).toEqual([]);
    expect(summary.data).toMatchObject({
        totalOutstanding: '85.00',
        totalOverdue: '85.00',
        unappliedVerifiedCash: expect.stringMatching(/^\d+\.\d{2}$/),
        aging: expect.objectContaining({
            current: expect.stringMatching(/^\d+\.\d{2}$/),
            days1To30: expect.stringMatching(/^\d+\.\d{2}$/),
            days31To60: expect.stringMatching(/^\d+\.\d{2}$/),
            days61To90: expect.stringMatching(/^\d+\.\d{2}$/),
            over90: expect.stringMatching(/^\d+\.\d{2}$/),
        }),
    });
    expect(receivableSummarySchema.safeParse(summary).success, JSON.stringify(summary)).toBe(true);
    await expect(
        main.getByText(/aging date determines how overdue each current balance is/),
    ).toBeVisible();
    await expect(main.getByText('JMD 85.00', { exact: true })).toHaveCount(3);
    const table = main.getByRole('table', { name: 'Customer receivable balances' });
    const search = main.getByRole('search', { name: 'Filter customer balances' });
    await expect(table.getByRole('link', { name: alpha.name })).toBeVisible();
    await expect(table.getByRole('link', { name: zulu.name })).toHaveCount(0);
    await main
        .getByRole('navigation', { name: 'Customer balance pages' })
        .getByRole('link', { name: 'Next' })
        .click();
    await expect(table.getByRole('link', { name: zulu.name })).toBeVisible();
    await expect(main.getByText('JMD 85.00', { exact: true })).toHaveCount(3);
    const outstandingOnly = search.getByRole('checkbox', {
        name: 'Customers with outstanding receivables only',
    });
    await outstandingOnly.check();
    await search.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page).toHaveURL(/outstandingOnly=true/);
    await expect(page).not.toHaveURL(/page=2/);
    await expect(table.getByRole('link', { name: cashOnly.name })).toHaveCount(0);
    await expect(main.getByText('JMD 85.00', { exact: true })).toHaveCount(3);
    await page.screenshot({ path: screenshot('dashboard-outstanding-only'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileCash = table.getByRole('cell').filter({
        hasText: formatJmdAmount(customerBody.data[0].unappliedCash),
    });
    await expect(mobileCash).toBeVisible();
    expect(await mobileCash.evaluate((cell) => cell.scrollWidth)).toBeLessThanOrEqual(
        await mobileCash.evaluate((cell) => cell.clientWidth),
    );
    await page.screenshot({ path: screenshot('dashboard-mobile'), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    await outstandingOnly.uncheck();
    await search.getByRole('button', { name: 'Apply filters' }).click();
    await search.getByLabel('Customer name or code').fill('Alpha');
    await search.getByLabel('Customer name or code').press('Enter');
    await expect(table.getByRole('link', { name: alpha.name })).toBeVisible();
    await expect(main.getByRole('navigation', { name: 'Customer balance pages' })).toContainText(
        '1 result',
    );
    await expect(
        main.getByText(formatJmdAmount(summary.data.unappliedVerifiedCash), { exact: true }),
    ).toBeVisible();
    const agingToggle = table.getByText('View aging', { exact: true });
    await agingToggle.focus();
    await page.keyboard.press('Enter');
    await expect(table.getByText('31-60 days overdue', { exact: true })).toBeVisible();
    await page.screenshot({ path: screenshot('dashboard'), fullPage: true });
    await search.getByLabel('Customer name or code').fill('No such customer');
    await search.getByLabel('Customer name or code').press('Enter');
    await expect(main.getByText('No customers match these filters.')).toBeVisible();

    await page.goto('/app/customers/' + alpha.id + '?organization=' + organization);
    const customerNavigation = main.getByRole('navigation', { name: 'Customer account pages' });
    await expect(customerNavigation.getByRole('link', { name: 'View statement' })).toBeVisible();
    await customerNavigation.getByRole('link', { name: 'Customer receivables' }).click();
    await expect(main.getByRole('heading', { name: alpha.name + ' receivables' })).toBeVisible();
    const invoiceSection = main.getByRole('region', { name: 'Outstanding invoices' });
    const filters = invoiceSection.getByRole('form', { name: 'Filter outstanding invoices' });
    const aging = main.getByRole('region', { name: 'Aging breakdown' });
    for (const [days, label] of [
        [0, 'Current'],
        [30, '1-30 days overdue'],
        [31, '31-60 days overdue'],
        [61, '61-90 days overdue'],
        [91, '91+ days overdue'],
    ] as const) {
        await filters.getByLabel('Aging date (Jamaica)').fill(plusDays(first.dueAt, days));
        await filters
            .getByRole('combobox', { name: /^Overdue/ })
            .selectOption(days === 0 ? 'false' : 'true');
        await filters.getByRole('button', { name: 'Apply filters' }).click();
        const customer = await (
            await api.get(
                'receivables/customers/' + alpha.id + '?asOfDate=' + plusDays(first.dueAt, days),
            )
        ).json();
        const fields = {
            0: 'current',
            30: 'days1To30',
            31: 'days31To60',
            61: 'days61To90',
            91: 'over90',
        } as const;
        const amount = customer.data.aging[fields[days]];
        expect(['30.00', '65.00']).toContain(amount);
        await expect(aging.getByText(label, { exact: true }).locator('..')).toContainText(
            'JMD ' + amount,
        );
        await expect(invoiceSection.getByRole('link', { name: first.invoiceNumber })).toBeVisible();
        if (days > 0)
            await expect(
                invoiceSection.getByRole('row', { name: new RegExp(first.invoiceNumber) }),
            ).toContainText(days + ' days overdue');
    }
    await filters.getByRole('combobox', { name: /^Aging bucket/ }).selectOption('31_TO_60');
    await filters.getByRole('button', { name: 'Apply filters' }).click();
    await expect(
        invoiceSection.getByText('No outstanding invoices match these filters.'),
    ).toBeVisible();

    const customerPath = base + '/' + alpha.id;
    await page.goto(
        customerPath + '?organization=' + organization + '&asOfDate=' + date + '&pageSize=1',
    );
    await expect(
        invoiceSection.getByRole('navigation', { name: 'Outstanding invoice pages' }),
    ).toContainText('Page 1 of 2');
    const invoiceLink = invoiceSection.getByRole('table').getByRole('link').first();
    const invoiceNumber = await invoiceLink.textContent();
    await invoiceLink.click();
    await expect(main.getByRole('heading', { name: invoiceNumber! })).toBeVisible();
    await expect(main.getByRole('link', { name: 'Customer receivables' })).toBeVisible();
    await page.goto(customerPath + '?organization=' + organization + '&asOfDate=' + date);
    await expect(invoiceSection.getByRole('link', { name: second.invoiceNumber })).toBeVisible();
    await page.screenshot({ path: screenshot('customer'), fullPage: true });

    const from = dateInJamaica(first.issuedAt);
    const to = dateInJamaica(finalPayment.verifiedAt!);
    const statementPath = customerPath + '/statement?organization=' + organization;
    const period = '&from=' + from + '&to=' + to;
    await page.goto(statementPath + period + '&pageSize=2');
    await expect(main.getByRole('heading', { name: 'Statement for ' + alpha.name })).toBeVisible();
    const entries = main.getByRole('table', { name: 'Historical statement entries' });
    await expect(entries.getByText('Invoice issued', { exact: true })).toHaveCount(2);
    await expect(main.getByText('Closing balance', { exact: true }).locator('..')).toContainText(
        'JMD 65.00',
    );
    await main
        .getByRole('navigation', { name: 'Statement pages' })
        .getByRole('link', { name: 'Next' })
        .click();
    await expect(entries.getByRole('row').nth(1)).toContainText('Payment allocation');
    await expect(entries.getByRole('row').nth(2)).toContainText('Allocation reversal');
    await expect(page).toHaveURL(/asOf=/);
    await expect(main.getByText('Closing balance', { exact: true }).locator('..')).toContainText(
        'JMD 65.00',
    );
    await expect(
        main.getByText('As-of timestamp (Jamaica)', { exact: true }).locator('..'),
    ).toContainText('GMT-5');
    await expect(main.getByText(/PRIVATE-|Private reversal reason/)).toHaveCount(0);
    await page.screenshot({ path: screenshot('statement'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: screenshot('statement-mobile'), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
    );

    await page.goto(statementPath + period + '&asOf=' + encodeURIComponent(allocationTime));
    await expect(entries.getByText('Payment allocation', { exact: true })).toBeVisible();
    await expect(entries.getByText('Allocation reversal', { exact: true })).toHaveCount(0);
    await expect(main.getByText('Closing balance', { exact: true }).locator('..')).toContainText(
        'JMD 55.00',
    );
    await expect(
        main.getByText('As-of timestamp (Jamaica)', { exact: true }).locator('..').locator('time'),
    ).toHaveAttribute('datetime', allocationTime);
    const after = plusDays(dateInJamaica(reversalTime), 1);
    const periodForm = main.getByRole('form', { name: 'Statement date range' });
    await periodForm.getByLabel('As-of timestamp with offset').fill('');
    await periodForm.getByLabel('From date (Jamaica)').fill(after);
    await periodForm.getByLabel('To date (Jamaica)').fill(after);
    await periodForm.getByRole('button', { name: 'Show statement' }).click();
    await expect(main.getByText('There are no statement entries in this period.')).toBeVisible();
    await expect(main.getByText('Opening balance', { exact: true }).locator('..')).toContainText(
        'JMD 65.00',
    );
    await expect(main.getByText('Closing balance', { exact: true }).locator('..')).toContainText(
        'JMD 65.00',
    );

    const partial = await verifiedPayment('5.00', 'PARTIAL-FIXTURE');
    await api.create('payments/' + partial.id + '/allocations', {
        allocations: [{ invoiceId: second.id, amount: '5.00' }],
    });
    await page.goto(customerPath + '?organization=' + organization + '&asOfDate=' + date);
    await filters.getByLabel('Settlement status').selectOption('PARTIALLY_PAID');
    await filters.getByRole('button', { name: 'Apply filters' }).click();
    const partialRow = invoiceSection.getByRole('row', { name: new RegExp(second.invoiceNumber) });
    await expect(partialRow).toContainText('Partially settled');
    await expect(partialRow).toContainText('JMD 30.00');
});

test('denies STAFF and discards an in-flight customer page when the organization changes', async ({
    page,
    request,
}) => {
    test.setTimeout(60_000);
    const owner = await createWebAuthFixture();
    const orgB = await owner.addOrganization('Second Business', 'MANAGER');
    const hidden = await owner.addCustomer('Alpha Private Customer');
    await owner.addCustomer('Beta Private Customer');
    await owner.addCustomer('Shared Context Check', { organizationId: orgB });
    const orgA = owner.organizationId;
    const base = '/app/receivables';
    await signIn(page, owner);
    await page.goto(base + '?organization=' + orgA + '&pageSize=1');
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: hidden.name })).toBeVisible();
    let release = () => {};
    const hold = new Promise<void>((resolve) => {
        release = resolve;
    });
    let requestStarted = () => {};
    const started = new Promise<void>((resolve) => {
        requestStarted = resolve;
    });
    const match = (url: URL) =>
        url.pathname === base &&
        url.searchParams.get('organization') === orgA &&
        url.searchParams.get('page') === '2';
    await page.route(match, async (route) => {
        requestStarted();
        await hold;
        await route.continue().catch(() => {});
    });
    try {
        await main
            .getByRole('navigation', { name: 'Customer balance pages' })
            .getByRole('link', { name: 'Next' })
            .click();
        await started;
        await page.getByLabel('Organization', { exact: true }).selectOption(orgB);
        await page.getByRole('button', { name: 'Switch organization' }).click();
        await expect(main.getByRole('link', { name: 'Shared Context Check' })).toBeVisible();
    } finally {
        release();
        await page.unroute(match);
    }
    await expect(main.getByText(/Private Customer/)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp('organization=' + orgB));
    await page.goto(base + '/' + hidden.id + '/statement?organization=' + orgB);
    await expect(main.getByRole('alert')).toContainText('unavailable');
    await expect(main.getByText(hidden.name)).toHaveCount(0);

    const staff = await createWebAuthFixture({ role: 'STAFF' });
    const staffCustomer = await staff.addCustomer('Staff Customer');
    const separate = await page
        .context()
        .browser()!
        .newPage({ baseURL: new URL(page.url()).origin });
    try {
        await signIn(separate, staff);
        const staffMain = separate.getByRole('main');
        await separate.goto(base + '?organization=' + staff.organizationId);
        await expect(staffMain.getByRole('alert')).toContainText('do not have permission');
        await expect(
            separate
                .getByRole('navigation', { name: 'Primary navigation' })
                .getByRole('link', { name: 'Receivables' }),
        ).toHaveCount(0);
        await separate.goto(
            base + '/' + staffCustomer.id + '/statement?organization=' + staff.organizationId,
        );
        await expect(staffMain.getByRole('alert')).toContainText('do not have permission');
        await separate.goto(
            '/app/customers/' + staffCustomer.id + '?organization=' + staff.organizationId,
        );
        await expect(staffMain.getByRole('heading', { name: staffCustomer.name })).toBeVisible();
        await expect(staffMain.getByRole('link', { name: 'View statement' })).toHaveCount(0);
        const staffApi = await organizationApi(request, staff);
        expect((await staffApi.get('receivables/summary')).status()).toBe(403);
        expect(
            (
                await staffApi.get(
                    'customers/' + staffCustomer.id + '/statements?from=2026-11-01&to=2026-11-30',
                )
            ).status(),
        ).toBe(403);
    } finally {
        await separate.close();
    }
});

test('shows a loading skeleton and retries the same filtered URL after an API outage', async ({
    page,
    request,
}) => {
    const owner = await createWebAuthFixture();
    await owner.addCustomer('Retry Customer');
    await signIn(page, owner);
    const mode = proxyOrigin + '/_fixture/mode';
    const path = '/app/receivables?organization=' + owner.organizationId + '&search=Retry';
    try {
        await request.post(mode, {
            data: { organizationDelay: 1200, organizationUnavailable: true },
        });
        await page.goto(path, { waitUntil: 'commit' });
        await expect(
            page.getByRole('status', { name: 'Loading receivables...' }).first(),
        ).toBeVisible();
        const main = page.getByRole('main');
        await expect(main.getByRole('alert')).toContainText(
            'Financial data is temporarily unavailable',
        );
        await request.post(mode, {
            data: { organizationDelay: 0, organizationUnavailable: false },
        });
        await main.getByRole('link', { name: 'Try again' }).click();
        await expect(main.getByRole('link', { name: 'Retry Customer' })).toBeVisible();
        await expect(page).toHaveURL(/search=Retry/);
    } finally {
        await request.post(mode, {
            data: { organizationDelay: 0, organizationUnavailable: false },
        });
    }
});
