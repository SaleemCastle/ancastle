import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/database/prisma.service.js';
import { AuthorizationService } from '../src/modules/authorization/authorization.service.js';
import { OrganizationContext } from '../src/modules/authorization/organization-context.js';
import { ReceivablesService } from '../src/modules/receivables/receivables.service.js';
import { temporaryDatabase } from '../src/test/temporary-database.js';

async function run() {
  const baseUrl = new URL(process.env.DATABASE_URL ?? '');
  if (!['127.0.0.1', 'localhost'].includes(baseUrl.hostname)) {
    throw new Error('Use a local disposable PostgreSQL server');
  }
  const database = await temporaryDatabase();
  const adapter = new PrismaPg({ connectionString: database.connectionString });
  const client = new PrismaClient({
    adapter,
    log: [{ emit: 'event', level: 'query' }],
    transactionOptions: { maxWait: 10000, timeout: 30000 },
  });
  const connection = await adapter.connect();
  try {
    const driver = connection.underlyingDriver();
    const user = await client.user.create({
      data: { email: 'finance-bench@example.test', passwordHash: 'unused' },
    });
    const service = new ReceivablesService(
      client as unknown as PrismaService,
      new AuthorizationService(),
    );
    const queries = new Map<string, string>();
    client.$on('query', (event) => {
      if (/^\s*(WITH|SELECT)\b/i.test(event.query))
        queries.set(event.query, event.params);
    });
    const summaries = [];
    const plans = [];
    for (const customers of [100, 1000, 5000]) {
      const organization = await client.organization.create({
        data: { name: 'Audit benchmark', slug: 'audit-' + customers },
      });
      const org = organization.id;
      const membership = await client.organizationMembership.create({
        data: { organizationId: org, userId: user.id, role: 'ADMIN' },
      });
      const context = new OrganizationContext(
        org,
        membership.id,
        user.id,
        'ADMIN',
      );
      const farm = await client.farm.create({
        data: { organizationId: org, code: 'F-1', name: 'Audit farm' },
      });
      const count = customers * 10;
      await client.$executeRaw`
        INSERT INTO customers (id, "organizationId", code, name, type, "updatedAt")
        SELECT md5(${org} || 'customer' || n)::uuid, ${org}::uuid, 'C-' || n, 'Benchmark customer ' || n,
          'BUSINESS', CURRENT_TIMESTAMP
        FROM generate_series(1, ${customers}::int) AS numbers(n)
      `;
      // Load only the read-model rows used by the benchmark. Order/fulfilment
      // and command history are synthetic references. Ordinary constraints and
      // triggers remain enabled for the separate integrity test suite.
      await client.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
          await tx.$executeRaw`
          INSERT INTO invoices (id, "organizationId", "farmId", "customerId", "orderId", "fulfilmentId",
            "invoiceNumber", "issuedAt", "dueAt", "customerBillingSnapshot", "paymentTermsSnapshot",
            "grossAmount", "taxTreatmentStatus", "taxPolicyReference", "taxPolicyVersion", "issuedByMembershipId")
          SELECT md5(${org} || 'invoice' || n)::uuid, ${org}::uuid, ${farm.id}::uuid,
            md5(${org} || 'customer' || ((n-1)/10+1))::uuid,
            md5(${org} || 'order' || n)::uuid, md5(${org} || 'posting' || n)::uuid, 'INV-' || lpad(n::text, 8, '0'),
            DATE '2026-10-20' - (n%190), DATE '2026-12-01' - (n%160), '{}', '{}',
            1000+(n%1000)*0.01, 'APPROVED_POLICY_NOT_CALCULATED', 'benchmark', '1', ${membership.id}::uuid
          FROM generate_series(1, ${count}::int) AS numbers(n)
        `;
          await tx.$executeRaw`
          INSERT INTO payments (id, "organizationId", "customerId", method, amount,
            "cashReceiptNumber", "evidenceKey", "recordedByMembershipId", "recordedAt")
          SELECT md5(${org} || 'payment' || n)::uuid, ${org}::uuid,
            md5(${org} || 'customer' || ((n-1)/10+1))::uuid,
            'CASH', 1100.00, 'R-' || n, 'CASH:r-' || n, ${membership.id}::uuid, TIMESTAMP '2026-11-01'
          FROM generate_series(1, ${count}::int) AS numbers(n) WHERE n % 5 < 3
        `;
          await tx.$executeRaw`
          INSERT INTO payment_lifecycle_events (id, "organizationId", "paymentId", type,
            "actorMembershipId", "selfVerification", reason, "createdAt")
          SELECT md5(${org} || event.kind::text || n)::uuid, ${org}::uuid, md5(${org} || 'payment' || n)::uuid,
            event.kind, ${membership.id}::uuid, event.kind = 'VERIFIED',
            CASE WHEN event.kind = 'REVERSED' THEN 'Benchmark correction' END, event.at
          FROM generate_series(1, ${count}::int) AS numbers(n)
          CROSS JOIN (VALUES ('RECORDED'::"PaymentLifecycleType", TIMESTAMP '2026-11-01'),
            ('VERIFIED', TIMESTAMP '2026-11-02'), ('REVERSED', TIMESTAMP '2026-11-25')) AS event(kind, at)
          WHERE n % 5 < 3 AND (event.kind = 'RECORDED' OR (event.kind = 'VERIFIED' AND n % 25 <> 2)
            OR (event.kind = 'REVERSED' AND n % 20 = 0))
        `;
          await tx.$executeRaw`
          INSERT INTO payment_allocations (id, "organizationId", "paymentId", "invoiceId", "customerId",
            currency, amount, "allocatedByMembershipId", "createdAt")
          SELECT md5(${org} || 'allocation' || n)::uuid, ${org}::uuid, md5(${org} || 'payment' || n)::uuid,
            md5(${org} || 'invoice' || n)::uuid, md5(${org} || 'customer' || ((n-1)/10+1))::uuid,
            'JMD', CASE WHEN n%5 = 0 THEN 1000+(n%1000)*0.01 ELSE 300 END, ${membership.id}::uuid, TIMESTAMP '2026-11-12'
          FROM generate_series(1, ${count}::int) AS numbers(n) WHERE n%5 IN (0,1)
        `;
          await tx.$executeRaw`
          INSERT INTO payment_allocation_reversals (id, "organizationId", "paymentId", "allocationId",
            amount, reason, "actorMembershipId", "createdAt")
          SELECT md5(${org} || 'reversal' || n)::uuid, ${org}::uuid, md5(${org} || 'payment' || n)::uuid,
            md5(${org} || 'allocation' || n)::uuid, 1000+(n%1000)*0.01, 'Benchmark correction',
            ${membership.id}::uuid, TIMESTAMP '2026-11-25'
          FROM generate_series(1, ${count}::int) AS numbers(n) WHERE n%20 = 0
        `;
        },
        { maxWait: 10000, timeout: 90000 },
      );
      await driver.query('ANALYZE');
      const customer = await client.customer.findFirstOrThrow({
        where: { organizationId: org, code: 'C-1' },
      });
      const page = { page: 1, pageSize: 25, asOfDate: '2026-12-01' };
      const operations = {
        'organization outstanding, aging and unapplied cash': () =>
          service.summary(context, page.asOfDate),
        'customer pagination': () => service.listCustomers(context, page),
        'outstanding-only customers': () =>
          service.listCustomers(context, { ...page, outstandingOnly: true }),
        'customer invoice list': () =>
          service.listInvoices(context, { ...page, customerId: customer.id }),
        'historical statement': () =>
          service.statement(context, customer.id, {
            page: 1,
            pageSize: 25,
            from: '2026-10-01',
            to: '2026-11-30',
            asOf: '2026-11-20T18:00:00.000Z',
          }),
      };
      for (const [operation, execute] of Object.entries(operations)) {
        queries.clear();
        let start = performance.now();
        await execute();
        const first = performance.now() - start;
        const sql = [...queries];
        const warm: number[] = [];
        for (let iteration = 0; iteration < 20; iteration++) {
          start = performance.now();
          await execute();
          warm.push(performance.now() - start);
        }
        warm.sort((a, b) => a - b);
        const measurement = {
          customers,
          invoices: count,
          operation,
          firstMs: first,
          medianMs: (warm[9]! + warm[10]!) / 2,
          p95Ms: warm[18]!,
          iterations: warm.length,
        };
        summaries.push(measurement);
        console.log(JSON.stringify(measurement));
        for (const [query, params] of sql) {
          const result = await driver.query(
            'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + query,
            JSON.parse(params) as unknown[],
          );
          plans.push({
            customers,
            operation,
            plan: result.rows[0]?.['QUERY PLAN'],
          });
        }
      }
    }
    if (process.argv[2]) {
      await writeFile(
        process.argv[2],
        JSON.stringify({ summaries, plans }, null, 2),
      );
    }
  } finally {
    await connection.dispose();
    await client.$disconnect();
    await database.dispose();
  }
}

await run();
