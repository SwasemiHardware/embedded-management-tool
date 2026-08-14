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
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS boms (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                product_id UUID REFERENCES products(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                version VARCHAR(50) DEFAULT '1.0',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """))
        
        await conn.execute(text("""
            CREATE TABLE IF NOT EXISTS bom_items (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                bom_id UUID REFERENCES boms(id) ON DELETE CASCADE,
                component_id UUID REFERENCES components(id) ON DELETE CASCADE,
                quantity_required INTEGER NOT NULL,
                reference_designators VARCHAR(255),
                is_dnm BOOLEAN NOT NULL DEFAULT FALSE,
                component_type_name VARCHAR(255)
            );
        """))
    print("BOM tables created successfully!")
    await engine.dispose()

if __name__ == "__main__":
    asyncio.run(init_db())
