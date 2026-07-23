-- ============================================================
-- Migration 009: Line-level Freight / Discount / TCS fields
--                + Party-wise Item Rate Master
-- ============================================================

-- ─── party_item_rates (already in schema, add UNIQUE if missing) ────────────
CREATE TABLE IF NOT EXISTS party_item_rates (
    id          SERIAL PRIMARY KEY,
    account_id  INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    item_id     INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    rate        NUMERIC(18, 4) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_party_item_rate UNIQUE (account_id, item_id)
);

-- ─── sales_invoice_lines: add freight / discount / TCS columns ──────────────
CREATE TABLE IF NOT EXISTS sales_invoice_lines (
    id               SERIAL PRIMARY KEY,
    journal_entry_id INTEGER REFERENCES journal_entries(id) ON DELETE CASCADE,
    item_id          INTEGER NOT NULL REFERENCES items(id),
    qty              NUMERIC(18, 4) NOT NULL DEFAULT 0,
    rate             NUMERIC(18, 4) NOT NULL DEFAULT 0,
    discount_pct     NUMERIC(8,  4) NOT NULL DEFAULT 0,
    discount_amt     NUMERIC(18, 4) NOT NULL DEFAULT 0,
    freight          NUMERIC(18, 4) NOT NULL DEFAULT 0,
    tcs_rate         NUMERIC(8,  4) NOT NULL DEFAULT 0,
    sgst_rate        NUMERIC(8,  4) NOT NULL DEFAULT 0,
    cgst_rate        NUMERIC(8,  4) NOT NULL DEFAULT 0,
    igst_rate        NUMERIC(8,  4) NOT NULL DEFAULT 0,
    taxable_amt      NUMERIC(18, 4) NOT NULL DEFAULT 0,
    sgst_amt         NUMERIC(18, 4) NOT NULL DEFAULT 0,
    cgst_amt         NUMERIC(18, 4) NOT NULL DEFAULT 0,
    igst_amt         NUMERIC(18, 4) NOT NULL DEFAULT 0,
    tcs_amt          NUMERIC(18, 4) NOT NULL DEFAULT 0,
    line_total       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- If the table already exists, add the new columns safely
ALTER TABLE sales_invoice_lines
    ADD COLUMN IF NOT EXISTS discount_pct  NUMERIC(8,  4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS discount_amt  NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS freight       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tcs_rate      NUMERIC(8,  4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tcs_amt       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS taxable_amt   NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS line_total    NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS journal_entry_id INTEGER REFERENCES journal_entries(id) ON DELETE CASCADE;

-- ─── purchase_invoice_lines: same columns ───────────────────────────────────
CREATE TABLE IF NOT EXISTS purchase_invoice_lines (
    id               SERIAL PRIMARY KEY,
    journal_entry_id INTEGER REFERENCES journal_entries(id) ON DELETE CASCADE,
    item_id          INTEGER NOT NULL REFERENCES items(id),
    qty              NUMERIC(18, 4) NOT NULL DEFAULT 0,
    rate             NUMERIC(18, 4) NOT NULL DEFAULT 0,
    discount_pct     NUMERIC(8,  4) NOT NULL DEFAULT 0,
    discount_amt     NUMERIC(18, 4) NOT NULL DEFAULT 0,
    freight          NUMERIC(18, 4) NOT NULL DEFAULT 0,
    tcs_rate         NUMERIC(8,  4) NOT NULL DEFAULT 0,
    sgst_rate        NUMERIC(8,  4) NOT NULL DEFAULT 0,
    cgst_rate        NUMERIC(8,  4) NOT NULL DEFAULT 0,
    igst_rate        NUMERIC(8,  4) NOT NULL DEFAULT 0,
    taxable_amt      NUMERIC(18, 4) NOT NULL DEFAULT 0,
    sgst_amt         NUMERIC(18, 4) NOT NULL DEFAULT 0,
    cgst_amt         NUMERIC(18, 4) NOT NULL DEFAULT 0,
    igst_amt         NUMERIC(18, 4) NOT NULL DEFAULT 0,
    tcs_amt          NUMERIC(18, 4) NOT NULL DEFAULT 0,
    line_total       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE purchase_invoice_lines
    ADD COLUMN IF NOT EXISTS discount_pct  NUMERIC(8,  4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS discount_amt  NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS freight       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tcs_rate      NUMERIC(8,  4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tcs_amt       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS taxable_amt   NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS line_total    NUMERIC(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS journal_entry_id INTEGER REFERENCES journal_entries(id) ON DELETE CASCADE;
