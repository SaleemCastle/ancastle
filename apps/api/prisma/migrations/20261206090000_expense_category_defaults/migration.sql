ALTER TABLE "expense_categories" ADD COLUMN "defaultKey" VARCHAR(40);

CREATE UNIQUE INDEX "expense_categories_organizationId_defaultKey_key"
  ON "expense_categories"("organizationId", "defaultKey");

-- Seed organizations that already exist, keeping one stable row per default key.
INSERT INTO "expense_categories" (id, "organizationId", "defaultKey", name, "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), o.id, d.key, d.name, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "organizations" o
CROSS JOIN (VALUES
  ('FEED', 'Feed'),
  ('LIVESTOCK', 'Livestock'),
  ('VETERINARY', 'Veterinary'),
  ('LABOUR', 'Labour'),
  ('UTILITIES', 'Utilities'),
  ('TRANSPORT', 'Transport'),
  ('EQUIPMENT', 'Equipment'),
  ('MAINTENANCE', 'Maintenance'),
  ('PACKAGING', 'Packaging'),
  ('OTHER', 'Other')
) AS d(key, name)
ON CONFLICT ("organizationId", "defaultKey") DO NOTHING;
