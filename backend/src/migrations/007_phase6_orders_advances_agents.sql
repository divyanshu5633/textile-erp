-- ============================================================
-- Textile ERP — Phase 6: Orders, Advances & Agents Migration
-- ============================================================

-- ─── Agents / Brokers ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS agents (
    id             SERIAL PRIMARY KEY,
    name           VARCHAR(200) NOT NULL,
    commission_pct NUMERIC(6, 4) NOT NULL DEFAULT 0,
    phone          VARCHAR(30),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agents_name ON agents (LOWER(TRIM(name)));

-- ─── Sale Orders ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sale_orders (
    id         SERIAL PRIMARY KEY,
    order_no   VARCHAR(50) NOT NULL,
    party_id   INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    order_date DATE NOT NULL,
    status     VARCHAR(20) NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'partial', 'fulfilled', 'cancelled')),
    narration  TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sale_orders_no ON sale_orders (LOWER(TRIM(order_no)));

CREATE TABLE IF NOT EXISTS sale_order_lines (
    id            SERIAL PRIMARY KEY,
    sale_order_id INTEGER NOT NULL REFERENCES sale_orders(id) ON DELETE CASCADE,
    item_id       INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    qty           NUMERIC(18, 4) NOT NULL DEFAULT 0,
    rate          NUMERIC(18, 4) NOT NULL DEFAULT 0
);

-- ─── Purchase Orders ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS purchase_orders (
    id         SERIAL PRIMARY KEY,
    order_no   VARCHAR(50) NOT NULL,
    party_id   INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    order_date DATE NOT NULL,
    status     VARCHAR(20) NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'partial', 'fulfilled', 'cancelled')),
    narration  TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_orders_no ON purchase_orders (LOWER(TRIM(order_no)));

CREATE TABLE IF NOT EXISTS purchase_order_lines (
    id                SERIAL PRIMARY KEY,
    purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    item_id           INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    qty               NUMERIC(18, 4) NOT NULL DEFAULT 0,
    rate              NUMERIC(18, 4) NOT NULL DEFAULT 0
);

-- ─── Advances (Upar Entry) ────────────────────────────────────────────────────
-- Records an advance received from a customer before the final invoice.
-- Advance posting: Dr. Cash/Bank, Cr. Party
-- When the invoice is created, adjusted_amount tracks how much has been applied.

CREATE TABLE IF NOT EXISTS advances (
    id                SERIAL PRIMARY KEY,
    account_id        INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    sale_order_id     INTEGER REFERENCES sale_orders(id) ON DELETE SET NULL,
    cash_bank_account_id INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
    amount            NUMERIC(18, 4) NOT NULL CHECK (amount > 0),
    adjusted_amount   NUMERIC(18, 4) NOT NULL DEFAULT 0,
    entry_date        DATE NOT NULL,
    journal_entry_id  INTEGER REFERENCES journal_entries(id) ON DELETE SET NULL,
    remarks           TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_advances_party ON advances (account_id);
CREATE INDEX IF NOT EXISTS idx_advances_order ON advances (sale_order_id);

-- ─── Extend journal_entries with agent + order references ────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'agent_id'
  ) THEN
    ALTER TABLE journal_entries ADD COLUMN agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'journal_entries' AND column_name = 'sale_order_id'
  ) THEN
    ALTER TABLE journal_entries ADD COLUMN sale_order_id INTEGER REFERENCES sale_orders(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_je_agent ON journal_entries (agent_id);
CREATE INDEX IF NOT EXISTS idx_je_sale_order ON journal_entries (sale_order_id);
