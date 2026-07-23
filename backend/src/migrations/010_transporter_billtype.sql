-- ============================================================
-- Migration 010: Transporter Master + Purchase Bill Type +
--               Transporter details on sale invoices
-- ============================================================

-- ─── Transporter Master ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS transporters (
    id             SERIAL PRIMARY KEY,
    name           VARCHAR(200) NOT NULL,
    vehicle_number VARCHAR(30),
    phone          VARCHAR(30),
    gstin          VARCHAR(20),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_transporters_name
    ON transporters (LOWER(TRIM(name)));

-- ─── Extend journal_entries for transporter + LR info ───────
-- Informational columns on Sale invoice entries for e-way bill
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'transporter_id'
  ) THEN
    ALTER TABLE journal_entries
      ADD COLUMN transporter_id  INTEGER REFERENCES transporters(id) ON DELETE SET NULL,
      ADD COLUMN vehicle_number  VARCHAR(30),
      ADD COLUMN lr_number       VARCHAR(50);
  END IF;
END
$$;

-- ─── Extend journal_entries for purchase bill_type ───────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'bill_type'
  ) THEN
    ALTER TABLE journal_entries
      ADD COLUMN bill_type VARCHAR(30) DEFAULT 'Input Goods'
        CHECK (bill_type IN ('Input Goods', 'Capital Goods', NULL));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_je_transporter ON journal_entries (transporter_id);
