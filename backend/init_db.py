"""Initialize all core database tables and enums."""
import asyncio
import os
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text
from dotenv import load_dotenv
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise Exception("DATABASE_URL not found in .env")

engine = create_async_engine(DATABASE_URL, echo=True)


async def init_db():
    async with engine.begin() as conn:
        # 1. Create custom enum types
        await conn.execute(text("""
            DO $$ BEGIN
                CREATE TYPE transaction_type AS ENUM ('IN', 'OUT', 'ADJUST');
            EXCEPTION
                WHEN duplicate_object THEN NULL;
            END $$;
        """))

        # 2. Core tables
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                username VARCHAR(255) UNIQUE NOT NULL,
                hashed_password VARCHAR(255) NOT NULL,
                role VARCHAR(50) DEFAULT 'user',
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
        """))

        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS sessions (
                id VARCHAR(255) PRIMARY KEY,
                user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TIMESTAMPTZ NOT NULL,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
        """))

        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS component_types (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                name VARCHAR(255) NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
        """))

        await conn.execute(text("""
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
        """))

        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS component_type_attributes (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                type_id UUID NOT NULL REFERENCES component_types(id) ON DELETE CASCADE,
                attribute_id UUID NOT NULL REFERENCES attributes(id) ON DELETE CASCADE,
                is_required BOOLEAN DEFAULT FALSE,
                sort_order INTEGER DEFAULT 0,
                UNIQUE(type_id, attribute_id)
            );
        """))

        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS components (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                type_id UUID NOT NULL REFERENCES component_types(id),
                attributes JSONB DEFAULT '{}'::jsonb,
                display_code VARCHAR(20),
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            );
        """))

        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS inventory_transactions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                component_id UUID NOT NULL REFERENCES components(id),
                user_id UUID NOT NULL REFERENCES users(id),
                type transaction_type NOT NULL,
                quantity_change INTEGER NOT NULL,
                resulting_quantity INTEGER NOT NULL,
                note TEXT,
                person_name VARCHAR(255),
                vendor_id UUID REFERENCES vendors(id),
                unit_price NUMERIC(14,4),
                created_at TIMESTAMPTZ DEFAULT NOW()
            );
        """))

        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_inventory_transactions_component
                ON inventory_transactions(component_id);
        """))

        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_inventory_transactions_created
                ON inventory_transactions(created_at DESC);
        """))

        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_components_display_code
                ON components(display_code);
        """))

        await conn.execute(text("""
            CREATE INDEX IF NOT EXISTS idx_components_type_id
                ON components(type_id);
        """))

    print("All core tables created successfully!")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(init_db())
