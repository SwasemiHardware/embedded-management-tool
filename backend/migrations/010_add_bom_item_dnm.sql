-- Migration: Add is_dnm flag to bom_items for per-item Do Not Mount marking
ALTER TABLE bom_items ADD COLUMN IF NOT EXISTS is_dnm BOOLEAN NOT NULL DEFAULT FALSE;
