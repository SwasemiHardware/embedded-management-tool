-- ======================================================================
--  Embedded Management Tool — Complete Database Schema
--  Developed by DIVY MISTRY & AYAZ PATEL
--  Run with:  psql -U <user> -d internal -f schema.sql
--  (Or on Windows:  psql -U postgres -d internal -f schema.sql)
--  Safe to run multiple times (all statements are idempotent).
-- ======================================================================

BEGIN;

-- ----------------------------------------------------------------------
-- Custom enum types
-- ----------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE transaction_type AS ENUM ('IN', 'OUT', 'ADJUST');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------
-- Core tables
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(255) UNIQUE NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'user',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
    id VARCHAR(255) PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS component_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attributes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(255) UNIQUE NOT NULL,
    display_name VARCHAR(255),
    description TEXT,
    data_type VARCHAR(50),
    default_unit VARCHAR(50),
    is_global BOOLEAN DEFAULT FALSE,
    options JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS component_type_attributes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type_id UUID NOT NULL REFERENCES component_types(id) ON DELETE CASCADE,
    attribute_id UUID NOT NULL REFERENCES attributes(id) ON DELETE CASCADE,
    is_required BOOLEAN DEFAULT FALSE,
    sort_order INTEGER DEFAULT 0,
    UNIQUE(type_id, attribute_id)
);

CREATE TABLE IF NOT EXISTS components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type_id UUID NOT NULL REFERENCES component_types(id),
    attributes JSONB DEFAULT '{}'::jsonb,
    display_code VARCHAR(20),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    component_id UUID NOT NULL REFERENCES components(id),
    user_id UUID NOT NULL REFERENCES users(id),
    type transaction_type NOT NULL,
    quantity_change INTEGER NOT NULL,
    resulting_quantity INTEGER NOT NULL,
    note TEXT,
    person_name VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ----------------------------------------------------------------------
-- Vendors
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    website VARCHAR(500),
    contact_email VARCHAR(255),
    contact_phone VARCHAR(100),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS component_vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    component_id UUID REFERENCES components(id) ON DELETE CASCADE,
    vendor_id UUID REFERENCES vendors(id) ON DELETE CASCADE,
    vendor_part_number VARCHAR(255),
    part_link VARCHAR(500),
    unit_price NUMERIC(14, 4),
    currency VARCHAR(10) DEFAULT 'INR',
    min_order_qty INTEGER DEFAULT 1,
    lead_time_days INTEGER,
    notes TEXT,
    pricing_tiers JSONB DEFAULT '[]'::jsonb,
    datasheet_url VARCHAR(500),
    is_preferred BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Link inventory transactions to vendors (added after vendors exist)
ALTER TABLE inventory_transactions
ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES vendors(id),
ADD COLUMN IF NOT EXISTS unit_price NUMERIC(14,4);

-- ----------------------------------------------------------------------
-- Products
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    attributes JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    file_name VARCHAR(500) NOT NULL,
    file_url VARCHAR(1000),
    file_type VARCHAR(100),
    file_size_bytes BIGINT,
    uploaded_by UUID REFERENCES users(id),
    file_category VARCHAR(50),
    file_directory VARCHAR(500) DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ----------------------------------------------------------------------
-- BOMs
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS boms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    version VARCHAR(50) DEFAULT '1.0',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bom_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bom_id UUID REFERENCES boms(id) ON DELETE CASCADE,
    component_id UUID REFERENCES components(id) ON DELETE CASCADE,
    quantity_required INTEGER NOT NULL,
    reference_designators VARCHAR(255),
    is_dnm BOOLEAN NOT NULL DEFAULT FALSE,
    component_type_name VARCHAR(255)
);

-- ----------------------------------------------------------------------
-- Component documents (design files: symbol/footprint/3D per component)
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS component_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    component_id UUID NOT NULL REFERENCES components(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    file_url TEXT NOT NULL,
    file_type VARCHAR(255),
    file_size_bytes BIGINT,
    uploaded_by UUID REFERENCES users(id),
    file_category VARCHAR(50) DEFAULT 'other',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_component_documents_component_id ON component_documents(component_id);

-- ----------------------------------------------------------------------
-- App config (system-wide key/value settings)
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_config (
    key VARCHAR(255) PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    description VARCHAR(500) DEFAULT '',
    updated_at TIMESTAMP DEFAULT NOW()
);

-- ----------------------------------------------------------------------
-- Indexes
-- ----------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_inventory_transactions_component ON inventory_transactions(component_id);
CREATE INDEX IF NOT EXISTS idx_inventory_transactions_created ON inventory_transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_components_display_code ON components(display_code);
CREATE INDEX IF NOT EXISTS idx_components_type_id ON components(type_id);
CREATE INDEX IF NOT EXISTS idx_product_documents_product_id ON product_documents(product_id);

-- ----------------------------------------------------------------------
-- Default seed data
-- ----------------------------------------------------------------------
INSERT INTO app_config (key, value, description) VALUES
    ('app_name', 'Embedded Management Tool', 'Application display name'),
    ('company_name', 'My Company', 'Organization name'),
    ('support_email', '', 'Support contact email')
ON CONFLICT (key) DO NOTHING;

COMMIT;

-- ======================================================================
--  Done. Verify with:  \dt
--  Expected tables: app_config, attributes, bom_items, boms,
--    component_type_attributes, component_types, component_vendors,
--    components, inventory_transactions, product_documents, products,
--    sessions, users, vendors
-- ======================================================================
