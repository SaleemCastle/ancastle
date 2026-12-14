import { expect, test } from '@playwright/test';
import { closeWebAuthDatabase, createWebAuthFixture } from '../../api/test/web-auth-fixture.js';
import { organizationApi, signIn } from './finance-fixtures';

test.afterEach(async () => {
    await closeWebAuthDatabase();
});

function jamaicaDate() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Jamaica',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

async function createConfirmedOrder(
    api: Awaited<ReturnType<typeof organizationApi>>,
    customerId: string,
    label: string,
    unitPrice: string,
) {
    const product = await api.create<{ id: string }>('sales-products', {
        name: label + ' product',
        kind: 'POULTRY',
    });
    const order = await api.create<{ id: string; version: number }>('orders', {
        customerId,
        currency: 'JMD',
        terms: { saleType: 'CASH', creditTermDays: null },
        lines: [
            {
                productId: product.id,
                expectedProduct: { kind: 'POULTRY', unit: 'EACH' },
                quantity: '2',
                unitPrice,
            },
        ],
    });
    await api.create(`orders/${order.id}/confirm`, {
        expectedOrderVersion: order.version,
    });
}

test('reconciles a real sales report and CSV to tenant-scoped confirmed orders', async ({
    page,
    request,
}) => {
    test.setTimeout(100_000);
    const owner = await createWebAuthFixture();
    const farm = await owner.addFarm('Reporting workflow farm', 'REPORT-WORKFLOW');
    const customer = await owner.addCustomer('Reporting workflow customer');
    const foreignOrganizationId = await owner.addOrganization(
        'Reporting workflow second tenant',
        'OWNER',
    );
    const foreignCustomer = await owner.addCustomer('Foreign report customer', {
        organizationId: foreignOrganizationId,
    });
    const api = await organizationApi(request, owner);
    const foreignApi = await organizationApi(request, owner, foreignOrganizationId);

    // Independent expected values: two birds at JMD 12.34 = JMD 24.68.
    await createConfirmedOrder(api, customer.id, 'Visible tenant', '12.3400');
    await createConfirmedOrder(foreignApi, foreignCustomer.id, 'Foreign tenant', '999.0000');

    const staff = await owner.addMember({ role: 'STAFF', farmIds: [farm.id] });
    const apiOrigin = process.env.ANCASTLE_E2E_API_ORIGIN ?? 'http://127.0.0.1:4310';
    const staffLogin = await request.post(apiOrigin + '/api/auth/login', {
        data: { email: staff.email, password: staff.password },
    });
    expect(staffLogin.ok()).toBe(true);
    const staffHeaders = { Authorization: 'Bearer ' + (await staffLogin.json()).accessToken };
    const staffSales = await request.get(
        `${apiOrigin}/api/organizations/${owner.organizationId}/reports/sales?fromDate=${jamaicaDate()}&toDate=${jamaicaDate()}`,
        { headers: staffHeaders },
    );
    expect(staffSales.ok()).toBe(true);
    expect((await staffSales.json()).data.report.summary).toMatchObject({
        confirmedOrderCount: '1',
        confirmedOrderValueJmd: '24.68',
    });
    const staffExpenses = await request.get(
        `${apiOrigin}/api/organizations/${owner.organizationId}/reports/expenses`,
        { headers: staffHeaders },
    );
    expect(staffExpenses.status()).toBe(403);

    await signIn(page, owner);
    const params = new URLSearchParams({
        organization: owner.organizationId,
        farm: farm.id,
        report: 'sales',
        fromDate: jamaicaDate(),
        toDate: jamaicaDate(),
    });
    await page.goto('/app/reports?' + params);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Detailed reporting workspace' })).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Sales by customer' })).toBeVisible();
    await expect(main).toContainText('Reporting workflow customer');
    await expect(main).not.toContainText('Foreign report customer');
    await expect(
        main.locator('article').filter({ hasText: 'Confirmed order value' }),
    ).toContainText('JMD $24.68');

    const directCsv = await api.get(
        `reports/sales/export.csv?fromDate=${jamaicaDate()}&toDate=${jamaicaDate()}&page=1&pageSize=20`,
    );
    expect(directCsv.status(), await directCsv.text()).toBe(200);

    const apiOrigin = process.env.ANCASTLE_E2E_API_ORIGIN ?? 'http://127.0.0.1:4310';
    const proxyOrigin = process.env.ANCASTLE_E2E_PROXY_ORIGIN;
    if (!proxyOrigin) throw new Error('Reporting browser workflow requires its auth proxy.');
    const proxyLogin = await request.post(apiOrigin + '/api/auth/login', {
        data: { email: owner.email, password: owner.password },
    });
    expect(proxyLogin.ok()).toBe(true);
    const proxyCsv = await request.get(
        `${proxyOrigin}/api/organizations/${owner.organizationId}/reports/sales/export.csv?fromDate=${jamaicaDate()}&toDate=${jamaicaDate()}&page=1&pageSize=20`,
        {
            headers: {
                Authorization: 'Bearer ' + (await proxyLogin.json()).accessToken,
            },
        },
    );
    expect(proxyCsv.status(), await proxyCsv.text()).toBe(200);

    const exportLink = page.getByRole('link', { name: 'Download CSV', exact: true });
    const [exportResponse] = await Promise.all([
        page.waitForResponse((response) =>
            new URL(response.url()).pathname.endsWith('/api/report-exports/sales'),
        ),
        exportLink.click(),
    ]);
    const csv = await exportResponse.text();
    expect(exportResponse.status(), csv).toBe(200);
    expect(exportResponse.headers()['content-disposition']).toContain(
        'attachment; filename="sales-performance-report.csv"',
    );
    expect(csv).toContain('America/Jamaica');
    expect(csv).toContain('JMD');
    expect(csv).toContain('Reporting workflow customer');
    expect(csv).not.toContain('Foreign report customer');
});
