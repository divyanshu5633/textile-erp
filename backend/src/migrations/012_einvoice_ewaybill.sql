-- ============================================================
-- Migration 012: E-Invoice (IRN) & E-Way Bill Columns
-- Adds columns to journal_entries to store government portal
-- IRN & E-Way Bill numbers, timestamps, and status.
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'irn'
  ) THEN
    ALTER TABLE journal_entries
      ADD COLUMN irn                    VARCHAR(64),
      ADD COLUMN irn_status             VARCHAR(20) DEFAULT 'GENERATED',
      ADD COLUMN irn_generated_at       TIMESTAMPTZ,
      ADD COLUMN ack_no                 VARCHAR(30),
      ADD COLUMN ack_date               TIMESTAMPTZ,
      ADD COLUMN eway_bill_no           VARCHAR(20),
      ADD COLUMN eway_bill_status        VARCHAR(20) DEFAULT 'GENERATED',
      ADD COLUMN eway_bill_generated_at TIMESTAMPTZ,
      ADD COLUMN eway_bill_valid_until  TIMESTAMPTZ;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_je_irn ON journal_entries (irn);
CREATE INDEX IF NOT EXISTS idx_je_eway_bill ON journal_entries (eway_bill_no);
