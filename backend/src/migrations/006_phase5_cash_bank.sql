-- ============================================================
-- Textile ERP — Phase 5: Cash & Bank Migration
-- ============================================================

-- ─── Add created_by_user_id to journal_entries if it doesn't exist ─────────
-- (Some earlier phases may have added this; guard with IF NOT EXISTS via DO block)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'created_by_user_id'
  ) THEN
    ALTER TABLE journal_entries ADD COLUMN created_by_user_id INTEGER;
  END IF;
END
$$;

-- ─── Seed: default "Cash in Hand" account ──────────────────────────────────
-- Uses the 'Cash-in-Hand' account group that was seeded in 001_init.sql
INSERT INTO accounts (name, group_id, opening_balance, opening_balance_type, is_party)
SELECT 'Cash in Hand',
       ag.id,
       0,
       'Dr',
       FALSE
FROM   account_groups ag
WHERE  ag.name = 'Cash-in-Hand'
  AND  NOT EXISTS (
         SELECT 1 FROM accounts WHERE LOWER(TRIM(name)) = 'cash in hand'
       )
LIMIT  1;

-- ─── payment_allocations ──────────────────────────────────────────────────
-- Links a receipt/payment journal entry to the specific invoice(s) it settles.
-- Supports partial payments: allocated_amount <= invoice's original amount.
--
-- payment_entry_id  → the Receipt or Payment journal_entry
-- invoice_entry_id  → the Sale or Purchase journal_entry being settled
-- party_id          → denormalized for quick per-party queries
-- allocated_amount  → how much of that invoice this payment covers

CREATE TABLE IF NOT EXISTS payment_allocations (
    id                 SERIAL PRIMARY KEY,
    payment_entry_id   INTEGER NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    invoice_entry_id   INTEGER NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
    party_id           INTEGER NOT NULL REFERENCES accounts(id),
    allocated_amount   NUMERIC(18, 4) NOT NULL CHECK (allocated_amount > 0),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Useful indexes
CREATE INDEX IF NOT EXISTS idx_palloc_payment ON payment_allocations (payment_entry_id);
CREATE INDEX IF NOT EXISTS idx_palloc_invoice ON payment_allocations (invoice_entry_id);
CREATE INDEX IF NOT EXISTS idx_palloc_party   ON payment_allocations (party_id);
