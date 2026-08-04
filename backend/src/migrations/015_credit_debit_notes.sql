-- ============================================================
-- Migration 015: Credit Note / Debit Note & IRN Cancellation Tracking
--
-- 1. Adds cancellation tracking columns to journal_entries:
--      cancelled_at, cancelled_by, cancellation_reason, reversal_entry_id
-- 2. Adds Credit/Debit Note linkage columns:
--      original_invoice_id, note_type
-- 3. Creates supporting indexes
-- ============================================================

DO $$
BEGIN
  -- Cancellation tracking
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'cancelled_at'
  ) THEN
    ALTER TABLE journal_entries
      ADD COLUMN cancelled_at        TIMESTAMPTZ,
      ADD COLUMN cancelled_by        VARCHAR(100),
      ADD COLUMN cancellation_reason VARCHAR(100),  -- IRP reason code: GSTIN_ERROR | DUPLICATE | ORDER_CANCELLED | OTHER
      ADD COLUMN reversal_entry_id   INT REFERENCES journal_entries(id);
  END IF;

  -- Credit Note / Debit Note linkage
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'original_invoice_id'
  ) THEN
    ALTER TABLE journal_entries
      ADD COLUMN original_invoice_id INT REFERENCES journal_entries(id),
      ADD COLUMN note_type           VARCHAR(20);   -- 'Credit Note' | 'Debit Note'
  END IF;

  -- IRN status: extend to allow 'CANCELLED' in addition to 'GENERATED'
  -- (the column already exists from migration 012; no DDL change needed — just a comment)

END $$;

-- Indexes for common lookup patterns
CREATE INDEX IF NOT EXISTS idx_je_cancelled_at        ON journal_entries (cancelled_at)        WHERE cancelled_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_je_reversal_entry      ON journal_entries (reversal_entry_id)   WHERE reversal_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_je_original_invoice    ON journal_entries (original_invoice_id) WHERE original_invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_je_note_type           ON journal_entries (note_type)           WHERE note_type IS NOT NULL;
