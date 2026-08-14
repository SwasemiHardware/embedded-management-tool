-- Migration: Prevent multiple BOMs from linking to the same product

-- First clean up any existing duplicates (keep the most recent BOM for each product)
DELETE FROM boms WHERE id IN (
    SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY updated_at DESC) AS rn
        FROM boms WHERE product_id IS NOT NULL
    ) dup WHERE dup.rn > 1
);

ALTER TABLE boms
ADD CONSTRAINT uq_boms_product_id UNIQUE (product_id);
