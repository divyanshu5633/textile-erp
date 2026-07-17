-- ============================================================
-- 003_seed_item_groups.sql — Seed default item groups
-- ============================================================

INSERT INTO item_groups (name) VALUES
    ('Yarn'),
    ('Chemicals'),
    ('Finished Fabric'),
    ('Sizing Material')
ON CONFLICT DO NOTHING;
