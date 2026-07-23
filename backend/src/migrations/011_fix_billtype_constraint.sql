-- ============================================================
-- Migration 011: Fix bill_type CHECK constraint
-- The IN (..., NULL) syntax doesn't properly reject invalid values;
-- replace with IS NULL OR bill_type IN (...) form.
-- ============================================================

DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  -- Drop the old (broken) inline check constraint by finding it
  SELECT conname INTO constraint_name
  FROM   pg_constraint c
  JOIN   pg_attribute  a ON a.attnum    = ANY(c.conkey)
                        AND a.attrelid  = c.conrelid
  JOIN   pg_class      t ON t.oid       = c.conrelid
  WHERE  t.relname  = 'journal_entries'
  AND    a.attname  = 'bill_type'
  AND    c.contype  = 'c'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE journal_entries DROP CONSTRAINT %I', constraint_name);
  END IF;

  -- Add the corrected constraint
  ALTER TABLE journal_entries
    ADD CONSTRAINT chk_journal_entries_bill_type
    CHECK (bill_type IS NULL OR bill_type IN ('Input Goods', 'Capital Goods'));
END
$$;
