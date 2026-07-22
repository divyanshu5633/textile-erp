-- ============================================================
-- Textile ERP — Migration 008: Order Fulfillment Tracking
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'purchase_order_id'
  ) THEN
    ALTER TABLE journal_entries ADD COLUMN purchase_order_id INTEGER REFERENCES purchase_orders(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_je_purchase_order ON journal_entries (purchase_order_id);
