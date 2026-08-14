# ======================================================================
#  Embedded Management Tool  —  Developed by
#    DIVY MISTRY  &  AYAZ PATEL
#  All rights reserved. This watermark is embedded in the source code
#  only and is not shown on the site.
# ======================================================================
import asyncio
import sys
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from database.postgres_db import engine
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


# Windows requires ProactorEventLoop for subprocess support (Playwright)
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

from routes import auth
from routes import component_types
from routes import components
from routes import attributes
from routes import type_attributes
from routes import component_files
from routes.altium import router as altium_router
from routes import inventory_transactions
from routes import export
from routes import products
from routes import boms
from routes import vendors
from routes import scraper
from routes import settings as settings_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    loop = asyncio.get_running_loop()
    print(f"[Event Loop] Event loop in use: {type(loop)}")
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        print("[Database] Database connection successful")
    except Exception as e:
        print(f"[Database] Database connection failed: {e}")
        raise

    yield  # Application runs here

    await engine.dispose()
    print("[Database] Database connection closed")


app = FastAPI(
    title="Embedded Management Tool API",
    version="1.0.0",
    lifespan=lifespan
)

# ------------------------------------------------------------------------------
# CORS
# ------------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "http://localhost:5175"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Component-Data", "X-Component-Count", "X-Product-Name", "X-Merged-Name"],
)

# ------------------------------------------------------------------------------
# Routers
# ------------------------------------------------------------------------------
app.include_router(auth.router)
app.include_router(component_types.router)
app.include_router(attributes.router)
app.include_router(type_attributes.router)
app.include_router(components.router)
app.include_router(component_files.router)
app.include_router(altium_router.router)
app.include_router(inventory_transactions.router)
app.include_router(export.router)
app.include_router(products.router)
app.include_router(boms.router)
app.include_router(vendors.router)
app.include_router(scraper.router)
app.include_router(settings_router.router)
