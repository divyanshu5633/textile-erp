-- ============================================================
-- Migration 013: Payment Modes and Bank Transaction References
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'payment_mode'
  ) THEN
    ALTER TABLE journal_entries
      ADD COLUMN payment_mode       VARCHAR(30),
      ADD COLUMN ref_no             VARCHAR(100),
      ADD COLUMN bank_name          VARCHAR(100),
      ADD COLUMN cheque_date        DATE,
      ADD COLUMN cheque_status      VARCHAR(30),
      ADD COLUMN card_last4         VARCHAR(10),
      ADD COLUMN card_approval_code VARCHAR(50);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_je_payment_mode ON journal_entries (payment_mode);
