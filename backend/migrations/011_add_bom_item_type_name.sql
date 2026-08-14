-- Migration: Add component_type_name to bom_items for DNM items (no component_id)
ALTER TABLE bom_items ADD COLUMN IF NOT EXISTS component_type_name VARCHAR(255);
