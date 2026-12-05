-- PostgreSQL sorts numeric NaN above finite numbers, so a positive check
-- alone permits it. Validate existing rows as well as future writes.
ALTER TABLE payments ADD CONSTRAINT payments_amount_finite
  CHECK ("amount" < 'Infinity'::numeric);
ALTER TABLE payment_allocations ADD CONSTRAINT payment_allocations_amount_finite
  CHECK ("amount" < 'Infinity'::numeric);
ALTER TABLE payment_allocation_reversals ADD CONSTRAINT payment_allocation_reversals_amount_finite
  CHECK ("amount" < 'Infinity'::numeric);

CREATE OR REPLACE FUNCTION lock_payment_organization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Preserve the lock mode shared with invoice issuance. A tuple lock alone
  -- does not invalidate a snapshot taken before a competing ledger commit.
  PERFORM 1 FROM organizations WHERE id = NEW."organizationId" FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment organization was not found' USING ERRCODE = '23503';
  END IF;
  -- Version the existing serialization row without changing tenant fields.
  -- A stale repeatable-read writer then gets a serialization failure.
  UPDATE organizations SET "isActive" = "isActive" WHERE id = NEW."organizationId";
  RETURN NEW;
END;
$$;

CREATE FUNCTION validate_invoice_commercial_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE billing jsonb; terms jsonb;
BEGIN
  SELECT
    jsonb_build_object(
      'code', o."customerCode", 'name', o."customerName",
      'contactPerson', o."customerContactPerson", 'phone', o."customerPhone",
      'email', o."customerEmail", 'address', o."customerAddress"
    ),
    jsonb_build_object('saleType', o."saleType", 'creditTermDays', o."creditTermDays")
  INTO billing, terms
  FROM orders o
  WHERE o."organizationId" = NEW."organizationId" AND o.id = NEW."orderId";

  IF NOT FOUND OR NEW."customerBillingSnapshot" IS DISTINCT FROM billing
    OR NEW."paymentTermsSnapshot" IS DISTINCT FROM terms THEN
    RAISE EXCEPTION 'invoice commercial snapshot does not match the order'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER invoice_commercial_snapshot_validate
  BEFORE INSERT ON invoices FOR EACH ROW EXECUTE FUNCTION validate_invoice_commercial_snapshot();
