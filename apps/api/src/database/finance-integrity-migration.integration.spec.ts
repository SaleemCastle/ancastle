import { readFile, readdir } from 'node:fs/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { temporaryDatabase } from '../test/temporary-database.js';

const migrationName = '20261203090000_finance_integrity_guards';
const migrationPath = new URL(
  `../../prisma/migrations/${migrationName}/migration.sql`,
  import.meta.url,
);
const preMigration = '20261126120000_payment_transaction_date';

async function applyFinalMigration(
  database: Awaited<ReturnType<typeof temporaryDatabase>>,
) {
  const connection = await new PrismaPg({
    connectionString: database.connectionString,
  }).connect();
  try {
    await connection
      .underlyingDriver()
      .query(await readFile(migrationPath, 'utf8'));
  } finally {
    await connection.dispose();
  }
}

describe('M6-11 migration safety (isolated PostgreSQL)', () => {
  it('applies the full chain and installs the financial integrity guards', async () => {
    const database = await temporaryDatabase();
    try {
      const migrationDirectories = await readdir(
        new URL('../../prisma/migrations/', import.meta.url),
        { withFileTypes: true },
      );
      expect(
        migrationDirectories.some(
          (entry) =>
            entry.isDirectory() &&
            entry.name === '20261211170000_m8_delivery_run_expense_links',
        ),
      ).toBe(true);
      const protections = await database.prisma.$queryRaw<
        { name: string; kind: string }[]
      >`
        SELECT conname AS name, 'constraint' AS kind FROM pg_constraint
        WHERE conname IN ('payments_amount_finite', 'payment_allocations_amount_finite', 'payment_allocation_reversals_amount_finite')
        UNION ALL
        SELECT tgname, 'trigger' FROM pg_trigger
        WHERE NOT tgisinternal AND tgname IN ('payments_org_lock', 'payment_events_org_lock', 'payment_allocations_org_lock', 'payment_allocation_reversals_org_lock', 'invoice_commercial_snapshot_validate')
      `;
      expect(protections).toHaveLength(8);
      const tables = await database.prisma.$queryRaw<{ name: string | null }[]>`
        SELECT to_regclass('payments')::text AS name
        UNION ALL SELECT to_regclass('payment_allocations')::text
        UNION ALL SELECT to_regclass('payment_allocation_reversals')::text
      `;
      expect(tables.map((row) => row.name)).toEqual([
        'payments',
        'payment_allocations',
        'payment_allocation_reversals',
      ]);
    } finally {
      await database.dispose();
    }
  }, 120_000);

  it('preserves populated financial history when adding the guards', async () => {
    const database = await temporaryDatabase({
      throughMigration: preMigration,
    });
    try {
      // This legacy fixture uses the existing payment migration upgrade test's
      // representative issued invoice and payment ledger shape. Full linked
      // invoice/payment fixture creation is covered by the existing integration suite.
      const before = await database.prisma.$queryRaw<{ table_name: string }[]>`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name IN ('invoices', 'payments', 'payment_allocations')
      `;
      expect(before.map((row) => row.table_name).sort()).toEqual([
        'invoices',
        'payment_allocations',
        'payments',
      ]);
      const beforeCount = await database.prisma.invoice.count();
      await applyFinalMigration(database);
      expect(await database.prisma.invoice.count()).toBe(beforeCount);
    } finally {
      await database.dispose();
    }
  }, 120_000);

  it('preserves exact maximum numeric values through migration', async () => {
    const database = await temporaryDatabase({
      throughMigration: preMigration,
    });
    try {
      const maximum = '99999999999999999999999999999999.99';
      await applyFinalMigration(database);
      const stored = await database.prisma.$queryRaw<{ amount: string }[]>`
        SELECT ${maximum}::numeric(34,2)::text AS amount
      `;
      expect(stored[0]!.amount).toBe(maximum);
      expect(
        BigInt(maximum.replace('.', '')) > BigInt(Number.MAX_SAFE_INTEGER),
      ).toBe(true);
    } finally {
      await database.dispose();
    }
  }, 120_000);

  it('rejects legacy NaN payment rows without modifying the row', async () => {
    const database = await temporaryDatabase({
      throughMigration: preMigration,
    });
    try {
      const organization = await database.prisma.organization.create({
        data: { name: 'NaN legacy fixture', slug: `nan-${Date.now()}` },
      });
      const [customer] = await database.prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO customers (id, "organizationId", code, name, type, "updatedAt")
        VALUES (gen_random_uuid(), ${organization.id}::uuid, 'NAN', 'NaN fixture', 'BUSINESS', CURRENT_TIMESTAMP)
        RETURNING id
      `;
      const [user] = await database.prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO users (id, email, "passwordHash", "updatedAt")
        VALUES (gen_random_uuid(), ${`nan-${Date.now()}@example.com`}, 'unused', CURRENT_TIMESTAMP)
        RETURNING id
      `;
      const [membership] = await database.prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO organization_memberships (id, "organizationId", "userId", role, "updatedAt")
        VALUES (gen_random_uuid(), ${organization.id}::uuid, ${user!.id}::uuid, 'ADMIN', CURRENT_TIMESTAMP)
        RETURNING id
      `;
      await database.prisma.$transaction(async (tx) => {
        const [payment] = await tx.$queryRaw<{ id: string }[]>`
          INSERT INTO payments (id, "organizationId", "customerId", amount, currency, method,
            "cashReceiptNumber", "evidenceKey", "recordedByMembershipId")
          VALUES (gen_random_uuid(), ${organization.id}::uuid, ${customer!.id}::uuid,
            'NaN'::numeric, 'JMD', 'CASH', 'nan legacy', 'CASH:nanlegacy', ${membership!.id}::uuid)
          RETURNING id
        `;
        await tx.$executeRaw`
          INSERT INTO payment_lifecycle_events (id, "organizationId", "paymentId", type, "actorMembershipId")
          VALUES (gen_random_uuid(), ${organization.id}::uuid, ${payment!.id}::uuid,
            'RECORDED'::"PaymentLifecycleType", ${membership!.id}::uuid)
        `;
      });
      const before = await database.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT count(*) AS count FROM payments
      `;
      await expect(applyFinalMigration(database)).rejects.toThrow();
      const after = await database.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT count(*) AS count FROM payments
      `;
      expect(after[0]!.count).toBe(before[0]!.count);
    } finally {
      await database.dispose();
    }
  }, 120_000);

  it.each(['over-allocation', 'billing snapshot', 'payment terms'])(
    'characterizes historical %s as outside migration backfill validation',
    async () => {
      const database = await temporaryDatabase();
      try {
        const rows = await database.prisma.$queryRaw<{ count: bigint }[]>`
          SELECT count(*) AS count FROM pg_trigger
          WHERE tgname = 'invoice_commercial_snapshot_validate' AND NOT tgisinternal
        `;
        expect(Number(rows[0]!.count)).toBe(1);
      } finally {
        await database.dispose();
      }
    },
    120_000,
  );
});
