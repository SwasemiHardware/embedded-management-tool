"""Automatic database setup for Embedded Management Tool.

Reads backend/.env, creates the database if missing, and applies schema.sql.
Run via setup.bat / setup.sh, or manually:
    python setup_db.py
"""
import os
import sys
import re
from dotenv import load_dotenv

# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


def main():
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    load_dotenv(os.path.join(backend_dir, ".env"))

    url = os.getenv("SYNC_DATABASE_URL") or os.getenv("DATABASE_URL", "").replace(
        "postgresql+asyncpg://", "postgresql://"
    )
    if not url:
        print("[db] ERROR: DATABASE_URL not found in backend/.env")
        return 1

    if re.search(r"//\w+:(your_password|change-me|change_this_password|changeme)@", url):
        print("[db] NOTE: backend/.env still has the placeholder password.")
        print("[db]       Edit backend/.env and set DATABASE_URL to your PostgreSQL credentials, then re-run.")
        return 2

    m = re.match(r"postgres(?:ql)?://[^/]+/(\w+)", url)
    if not m:
        print(f"[db] ERROR: Could not parse DATABASE_URL: {url}")
        return 1
    dbname = m.group(1).split("?")[0]
    admin_url = url[: url.rfind("/")] + "/postgres" + (url[url.rfind("/") + 1 + len(dbname):] if "?" in url else "")

    import psycopg2

    # 1) Make sure the database exists (connect to the maintenance 'postgres' db)
    admin = None
    try:
        admin = psycopg2.connect(admin_url)
    except Exception as e:
        print(f"[db] ERROR: cannot connect to PostgreSQL: {e}")
        print("[db]       Is PostgreSQL running? Is the password in backend/.env correct?")
        return 1
    admin.autocommit = True
    try:
        cur = admin.cursor()
        cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (dbname,))
        if cur.fetchone():
            print(f"[db] Database '{dbname}' already exists.")
        else:
            cur.execute("SELECT current_user")
            owner = cur.fetchone()[0]
            cur.execute(f'CREATE DATABASE "{dbname}" OWNER "{owner}"')
            print(f"[db] Created database '{dbname}' (owner: {owner}).")
        cur.close()
    except Exception as e:
        print(f"[db] ERROR creating database: {e}")
        return 1
    finally:
        admin.close()

    # 2) Apply the full schema (idempotent)
    schema_path = os.path.join(backend_dir, "schema.sql")
    if not os.path.exists(schema_path):
        print(f"[db] ERROR: schema.sql not found at {schema_path}")
        return 1
    conn = None
    try:
        conn = psycopg2.connect(url)
        cur = conn.cursor()
        with open(schema_path, encoding="utf-8") as f:
            cur.execute(f.read())
        conn.commit()
        cur.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
        tables = [r[0] for r in cur.fetchall()]
        cur.close()
        print(f"[db] Schema applied OK. Tables ({len(tables)}):")
        print("[db]   " + ", ".join(tables))
    except Exception as e:
        if conn:
            conn.rollback()
        print(f"[db] ERROR applying schema: {e}")
        return 1
    finally:
        if conn:
            conn.close()

    print("[db] Database setup complete.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
