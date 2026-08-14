-- Migration: Add datasheet_url to component_vendors
-- Stores the datasheet URL scraped from distributor product pages

ALTER TABLE component_vendors
ADD COLUMN IF NOT EXISTS datasheet_url VARCHAR(500);
