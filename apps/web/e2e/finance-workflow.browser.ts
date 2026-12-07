import { expect, test } from '@playwright/test';
import type { Payment } from '@ancastle/types';
import { createWebAuthFixture, closeWebAuthDatabase } from '../../api/test/web-auth-fixture.js';
import { invoiceSource, organizationApi, signIn } from './finance-fixtures';

test.afterEach(async () => {
    await closeWebAuthDatabase();
});

test('reconciles one issued invoice through verified cash to a zero-balance statement', async ({
    page,
    request,
}) => {
    test.setTimeout(100_000);
    test.skip(
        process.env.ANCASTLE_E2E_INVOICE_ISSUANCE !== '1' ||
            process.env.ANCASTLE_E2E_SALES_FULFILMENT !== '1',
        'Invoice workflow flags are enabled only for the disposable browser-test database.',
    );

    const owner = await createWebAuthFixture();
    const farm = await owner.addFarm('M6 Workflow Farm', 'M6-WORKFLOW');
    const customer = await owner.addCustomer('M6 Workflow Customer');
    const api = await organizationApi(request, owner);
    const createInvoice = await invoiceSource(api, farm.id, customer.id);
    const invoice = await createInvoice('40.00');
    const jamaicaDate = (instant: string) =>
        new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Jamaica',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date(instant));
    expect(invoice.currency).toBe('JMD');
    expect(invoice.grossAmount).toBe('40.00');

    await signIn(page, owner);
    await page.goto('/app/payments?organization=' + owner.organizationId);
    await page.getByRole('button', { name: 'Record payment', exact: true }).click();
    const record = page.getByRole('dialog', { name: 'Record payment' });
    await record.getByLabel('Customer', { exact: true }).selectOption(customer.id);
    await record.getByLabel('Amount (JMD)', { exact: true }).fill('40.00');
    await record
        .getByLabel('Transaction date (Jamaica)')
        .fill(jamaicaDate(new Date().toISOString()));
    await record.getByLabel('Cash receipt number').fill('M6-WORKFLOW-001');
    await record.getByRole('checkbox').check();
    await record.getByRole('button', { name: 'Record payment', exact: true }).click();
    await expect(page.getByRole('status')).toContainText(
        'Payment recorded and awaiting verification.',
    );

    await page.getByRole('link', { name: 'M6-WORKFLOW-001' }).click();
    await expect(page.getByText('Pending verification', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Allocate payment' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Verify payment' }).click();
    const verify = page.getByRole('dialog', { name: 'Verify payment' });
    await verify.getByRole('checkbox').check();
    await verify.getByRole('button', { name: 'Verify payment' }).click();
    await expect(page.getByText('Verified by the recorder')).toBeVisible();

    await page.getByRole('button', { name: 'Allocate payment' }).click();
    const allocate = page.getByRole('dialog', { name: 'Allocate payment' });
    await allocate.getByRole('button', { name: 'Add invoice ' + invoice.invoiceNumber }).click();
    await allocate
        .getByRole('textbox', { name: new RegExp('Allocation for ' + invoice.invoiceNumber) })
        .fill('40.00');
    await allocate.getByRole('checkbox').check();
    await allocate.getByRole('button', { name: 'Allocate payment', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Payment allocations saved.');
    await expect(page.getByText('JMD 0.00', { exact: true })).toBeVisible();

    const payments = await api.get('payments');
    expect(payments.ok()).toBe(true);
    const paymentList = (await payments.json()) as { data: Payment[] };
    const payment = paymentList.data.find((item) => item.cashReceiptNumber === 'M6-WORKFLOW-001');
    expect(payment).toMatchObject({ status: 'VERIFIED', amount: '40.00' });
    if (!payment) throw new Error('The recorded cash payment was not returned by the API.');

    const balanceResponse = await api.get('payments/invoices/' + invoice.id + '/balance');
    expect(balanceResponse.ok()).toBe(true);
    expect((await balanceResponse.json()).data).toMatchObject({
        grossAmount: '40.00',
        allocatedAmount: '40.00',
        outstandingAmount: '0.00',
    });

    if (!payment.verifiedAt) throw new Error('The verified payment is missing its event time.');
    const dateRange =
        '&from=' + jamaicaDate(invoice.issuedAt) + '&to=' + jamaicaDate(payment.verifiedAt);
    const statementResponse = await api.get(
        'customers/' + customer.id + '/statements?' + dateRange.slice(1),
    );
    expect(statementResponse.ok()).toBe(true);
    const statementBody = await statementResponse.json();
    expect(JSON.stringify(statementBody)).toContain('INVOICE');
    expect(JSON.stringify(statementBody)).toContain('PAYMENT_ALLOCATION');

    await page.goto(
        '/app/receivables/' +
            customer.id +
            '/statement?organization=' +
            owner.organizationId +
            dateRange,
    );
    const main = page.getByRole('main');
    await expect(
        main.getByRole('heading', { name: 'Statement for ' + customer.name }),
    ).toBeVisible();
    const entries = main.getByRole('table', { name: 'Historical statement entries' });
    await expect(entries.getByText('Invoice issued', { exact: true })).toBeVisible();
    await expect(entries.getByText('Payment allocation', { exact: true })).toBeVisible();
    await expect(main.getByText('Closing balance', { exact: true }).locator('..')).toContainText(
        'JMD 0.00',
    );
});
