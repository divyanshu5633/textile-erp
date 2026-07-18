-- 004_item_gst_rate.sql
-- Add default gst_rate to items table

ALTER TABLE items ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 5.00;
