-- Migration: Allow multiple BOMs per product (remove UNIQUE constraint)
ALTER TABLE boms DROP CONSTRAINT IF EXISTS uq_boms_product_id;
