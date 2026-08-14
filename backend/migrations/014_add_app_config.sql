-- Migration: Create app_config table for system-wide key-value settings
CREATE TABLE IF NOT EXISTS app_config (
    key VARCHAR(255) PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    description VARCHAR(500) DEFAULT '',
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Seed default config values (only if not exist)
INSERT INTO app_config (key, value, description) VALUES
    ('app_name', 'Embedded Management Tool', 'Application display name'),
    ('company_name', 'My Company', 'Organization name'),
    ('support_email', '', 'Support contact email')
ON CONFLICT (key) DO NOTHING;
