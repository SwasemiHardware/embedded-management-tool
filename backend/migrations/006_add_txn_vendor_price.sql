-- Migration: Add vendor_id and unit_price to inventory_transactions
-- Allows tracking which vendor components were purchased from and at what price

ALTER TABLE inventory_transactions
ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES vendors(id),
ADD COLUMN IF NOT EXISTS unit_price NUMERIC(14,4);
