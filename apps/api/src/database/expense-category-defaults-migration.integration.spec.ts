import { readFile } from 'node:fs/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { temporaryDatabase } from '../test/temporary-database.js';

const migrationName = '20261206090000_expense_category_defaults';
const migrationPath = new URL(
  `../../prisma/migrations/${migrationName}/migration.sql`,
  import.meta.url,
);

describe('expense category defaults migration (isolated PostgreSQL)', () => {
  it('backfills the organizations that exist when the migration is applied', async () => {
    const database = await temporaryDatabase({
      throughMigration: '20261205230000_expense_persistence_audit_history',
    });
    try {
      const beforeMigration = await database.prisma.organization.create({
        data: { name: 'Existing organization', slug: `existing-${Date.now()}` },
      });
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

      const existingDefaults = await database.prisma.expenseCategory.findMany({
        where: {
          organizationId: beforeMigration.id,
          defaultKey: { not: null },
        },
        select: { defaultKey: true, name: true, isActive: true },
      });
      expect(existingDefaults).toHaveLength(10);
      expect(existingDefaults.every((category) => category.isActive)).toBe(
        true,
      );
    } finally {
      await database.dispose();
    }
  }, 120_000);
});
