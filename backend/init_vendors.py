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
engine = create_async_engine(DATABASE_URL, echo=True)

async def init_db():
    async with engine.begin() as conn:
        await conn.execute(text("""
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
        """))

        await conn.execute(text("""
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
        """))

    print("Vendor tables created successfully!")
    await engine.dispose()

if __name__ == "__main__":
    asyncio.run(init_db())
