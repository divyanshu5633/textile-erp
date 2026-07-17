-- ============================================================
-- Textile ERP — Phase 1 Schema Migration
-- ============================================================

-- ─── Chart of Accounts ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS account_groups (
    id               SERIAL PRIMARY KEY,
    name             VARCHAR(120) NOT NULL,
    parent_group_id  INTEGER REFERENCES account_groups(id) ON DELETE RESTRICT,
    -- main_group is the top-level classification per Indian accounting convention
    main_group       VARCHAR(30) NOT NULL CHECK (main_group IN (
                         'Assets', 'Liabilities', 'Income', 'Expense'
                     )),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
    id                    SERIAL PRIMARY KEY,
    name                  VARCHAR(200) NOT NULL,
    group_id              INTEGER NOT NULL REFERENCES account_groups(id) ON DELETE RESTRICT,
    -- Opening balance is as of the books-opening date (typically start of financial year)
    opening_balance       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    opening_balance_type  VARCHAR(2) NOT NULL DEFAULT 'Dr' CHECK (opening_balance_type IN ('Dr', 'Cr')),
    is_party              BOOLEAN NOT NULL DEFAULT FALSE,   -- TRUE for customers / suppliers
    gst_number            VARCHAR(20),
    credit_limit          NUMERIC(18, 4),
    address               TEXT,
    phone                 VARCHAR(30),
    is_active             BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure account names are unique (same as Tally's restriction)
CREATE UNIQUE INDEX IF NOT EXISTS uq_accounts_name ON accounts (LOWER(TRIM(name)));

-- ─── Ledger Engine ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS journal_entries (
    id           SERIAL PRIMARY KEY,
    entry_date   DATE NOT NULL,
    voucher_type VARCHAR(50) NOT NULL,   -- e.g. 'Purchase', 'Sale', 'Payment', 'Receipt', 'Contra', 'Journal'
    voucher_no   VARCHAR(50) NOT NULL,
    narration    TEXT,
    created_by   VARCHAR(100) NOT NULL DEFAULT 'system',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS journal_lines (
    id               SERIAL PRIMARY KEY,
    journal_entry_id INTEGER NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_id       INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    -- Exactly one of debit_amount / credit_amount must be non-zero per line
    debit_amount     NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (debit_amount  >= 0),
    credit_amount    NUMERIC(18, 4) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
    -- Each line is either a debit OR a credit, never both
    CONSTRAINT chk_one_side CHECK (
        (debit_amount > 0 AND credit_amount = 0) OR
        (credit_amount > 0 AND debit_amount = 0)
    )
);

-- Useful for ledger queries: "all lines for account X ordered by date"
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines (account_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry   ON journal_lines (journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_date  ON journal_entries (entry_date);

-- ─── Item Groups & Items ────────────────────────────────────

CREATE TABLE IF NOT EXISTS item_groups (
    id         SERIAL PRIMARY KEY,
    name       VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS items (
    id                  SERIAL PRIMARY KEY,
    name                VARCHAR(200) NOT NULL,
    group_id            INTEGER NOT NULL REFERENCES item_groups(id) ON DELETE RESTRICT,
    unit                VARCHAR(20) NOT NULL DEFAULT 'Mtrs',  -- Meters / Kg / Nos etc.
    hsn_code            VARCHAR(20),
    opening_stock       NUMERIC(18, 4) NOT NULL DEFAULT 0,
    opening_stock_value NUMERIC(18, 4) NOT NULL DEFAULT 0,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_items_name ON items (LOWER(TRIM(name)));

-- ─── Seed: root account groups (Indian convention) ──────────

INSERT INTO account_groups (name, parent_group_id, main_group) VALUES
    ('Capital Account',         NULL, 'Liabilities'),
    ('Loans (Liability)',        NULL, 'Liabilities'),
    ('Current Liabilities',     NULL, 'Liabilities'),
    ('Sundry Creditors',        NULL, 'Liabilities'),
    ('Fixed Assets',            NULL, 'Assets'),
    ('Current Assets',          NULL, 'Assets'),
    ('Bank Accounts',           NULL, 'Assets'),
    ('Cash-in-Hand',            NULL, 'Assets'),
    ('Sundry Debtors',          NULL, 'Assets'),
    ('Purchase Accounts',       NULL, 'Expense'),
    ('Direct Expenses',         NULL, 'Expense'),
    ('Indirect Expenses',       NULL, 'Expense'),
    ('Sales Accounts',          NULL, 'Income'),
    ('Direct Income',           NULL, 'Income'),
    ('Indirect Income',         NULL, 'Income')
ON CONFLICT DO NOTHING;
