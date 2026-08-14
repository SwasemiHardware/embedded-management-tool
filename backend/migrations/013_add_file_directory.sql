-- Migration: Add file_directory to product_documents for subfolder uploads
ALTER TABLE product_documents ADD COLUMN IF NOT EXISTS file_directory VARCHAR(500) DEFAULT '';
