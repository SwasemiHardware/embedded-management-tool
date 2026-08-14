"""Run all pending SQL migrations using the async engine."""
import asyncio
import os
from database.postgres_db import engine
from sqlalchemy import text
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


MIGRATIONS_DIR = "migrations"


async def run_migration():
    files = sorted(f for f in os.listdir(MIGRATIONS_DIR) if f.endswith(".sql"))

    if not files:
        print("No migration files found.")
        return

    async with engine.connect() as conn:
        for sql_file in files:
            path = os.path.join(MIGRATIONS_DIR, sql_file)
            print(f"Applying {sql_file}...")
            with open(path, "r") as f:
                content = f.read()
            for stmt in content.split(";"):
                stmt = stmt.strip()
                if stmt:
                    await conn.execute(text(stmt + ";"))
        await conn.commit()
        print(f"All {len(files)} migration(s) applied successfully.")


if __name__ == "__main__":
    asyncio.run(run_migration())
