-- 005_phase4_inventory.sql
-- Departments, Stock Movements, Item Consumption Ratios (BOM)

CREATE TABLE IF NOT EXISTS departments (
    id         SERIAL PRIMARY KEY,
    name       VARCHAR(120) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id                   SERIAL PRIMARY KEY,
    item_id              INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    movement_type        VARCHAR(30) NOT NULL CHECK (movement_type IN (
                             'purchase', 'sale', 'production_in', 'production_out', 'adjustment'
                         )),
    qty                  NUMERIC(18, 4) NOT NULL CHECK (qty > 0),
    reference_voucher_id INTEGER REFERENCES journal_entries(id) ON DELETE SET NULL,
    department_id        INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    entry_date           DATE NOT NULL,
    narration            TEXT,
    created_by           VARCHAR(100) NOT NULL DEFAULT 'system',
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS item_consumption_ratios (
    id               SERIAL PRIMARY KEY,
    finished_item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    raw_item_id      INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    qty_per_unit     NUMERIC(18, 4) NOT NULL CHECK (qty_per_unit > 0),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_consumption_pair UNIQUE (finished_item_id, raw_item_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements (item_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_dept ON stock_movements (department_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_date ON stock_movements (entry_date);

INSERT INTO departments (name) VALUES ('Loom Shed 1'), ('Godown') ON CONFLICT DO NOTHING;
