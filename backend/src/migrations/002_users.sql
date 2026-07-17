-- ============================================================
-- 002_users.sql — Users table + seed Admin
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(120) NOT NULL,
    email         VARCHAR(200) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    -- Roles from §6 of PROJECT_SPEC.md
    role          VARCHAR(20)  NOT NULL DEFAULT 'billing'
                      CHECK (role IN ('admin', 'office', 'billing', 'accountant')),
    is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email ON users (LOWER(TRIM(email)));

-- Add created_by_user_id FK to journal_entries (nullable — system entries have NULL)
ALTER TABLE journal_entries
    ADD COLUMN IF NOT EXISTS created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- ─── Seed Admin user ─────────────────────────────────────────────────────────
-- Password: Admin@1234   (bcrypt hash generated with cost=10)
-- Change after first login via /api/auth/change-password
INSERT INTO users (name, email, password_hash, role)
VALUES (
    'Admin',
    'admin@textile-erp.local',
    '$2b$10$V4aJvGVpmJ5MUTPglHPFIe8TUC7I3egIDb41uYINHJMFFTXqXQUqe',
    'admin'
)
ON CONFLICT DO NOTHING;
