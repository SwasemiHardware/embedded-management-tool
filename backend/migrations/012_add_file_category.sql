-- Migration: Add file_category to product_documents for hardware/firmware/mechanical
ALTER TABLE product_documents ADD COLUMN IF NOT EXISTS file_category VARCHAR(50);
