-- Migration 014: Company Master & Multi-Company Data Isolation Support

-- 1. Create companies table
CREATE TABLE IF NOT EXISTS companies (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    gstin VARCHAR(20),
    address TEXT,
    financial_year_start DATE NOT NULL DEFAULT '2026-04-01',
    financial_year_end DATE NOT NULL DEFAULT '2027-03-31',
    logo TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Seed default company ("Textile ERP Demo Co.") if non-existent
INSERT INTO companies (id, name, gstin, address, financial_year_start, financial_year_end)
VALUES (1, 'Textile ERP Demo Co.', '24AAACT1234A1Z5', '101 Textile Market, Ring Road, Surat', '2026-04-01', '2027-03-31')
ON CONFLICT (id) DO NOTHING;

SELECT setval('companies_id_seq', (SELECT GREATEST(MAX(id), 1) FROM companies));

-- Helper macro function or block to safely add company_id to all business tables
DO $$
DECLARE
    t text;
    tables text[] := ARRAY[
        'account_groups',
        'accounts',
        'item_groups',
        'items',
        'journal_entries',
        'journal_lines',
        'departments',
        'stock_movements',
        'item_consumption_ratios',
        'payment_allocations',
        'agents',
        'sale_orders',
        'sale_order_lines',
        'purchase_orders',
        'purchase_order_lines',
        'advances',
        'party_item_rates',
        'sales_invoice_lines',
        'purchase_invoice_lines',
        'transporters'
    ];
BEGIN
    FOREACH t IN ARRAY tables LOOP
        -- Add column if not exists
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS company_id INT REFERENCES companies(id);', t);
        -- Backfill existing rows to company_id = 1
        EXECUTE format('UPDATE %I SET company_id = 1 WHERE company_id IS NULL;', t);
        -- Set NOT NULL constraint
        EXECUTE format('ALTER TABLE %I ALTER COLUMN company_id SET NOT NULL;', t);
    END LOOP;
END $$;

-- 3. Replace global unique indices with per-company unique indices
DROP INDEX IF EXISTS uq_accounts_name;
CREATE UNIQUE INDEX IF NOT EXISTS uq_accounts_company_name ON accounts (company_id, LOWER(TRIM(name)));

DROP INDEX IF EXISTS uq_items_name;
CREATE UNIQUE INDEX IF NOT EXISTS uq_items_company_name ON items (company_id, LOWER(TRIM(name)));

