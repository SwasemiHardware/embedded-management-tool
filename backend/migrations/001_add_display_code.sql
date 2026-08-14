-- Migration: Add display_code to components for human-friendly UIDs
-- Format: {TYPE_ABBREV}{SEQ:04d}  e.g. MICR0001, RESI0002

ALTER TABLE components ADD COLUMN IF NOT EXISTS display_code VARCHAR(20);

-- Backfill existing components with a per-type sequential code
UPDATE components c
SET display_code = sub.display_code
FROM (
  SELECT
    c2.id,
    UPPER(LEFT(t.name, 4)) || LPAD(
      ROW_NUMBER() OVER (PARTITION BY c2.type_id ORDER BY c2.created_at)::TEXT,
      4, '0'
    ) AS display_code
  FROM components c2
  JOIN component_types t ON c2.type_id = t.id
) sub
WHERE c.id = sub.id;

ALTER TABLE components ALTER COLUMN display_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_components_display_code ON components(display_code);
