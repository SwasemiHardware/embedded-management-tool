from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import os 
from dotenv import load_dotenv
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'


load_dotenv()

# ------------------------------------------------------------------------------
# ✅ Async Engine (Database Connection Pool)
# ------------------------------------------------------------------------------
# In large-scale systems, the engine represents the core DB connection manager.
# `create_async_engine` creates a non-blocking PostgreSQL engine using asyncpg.
# - Uses connection pooling for performance and concurrency.
# - `pool_pre_ping=True` ensures stale/broken connections are detected and replaced.
# - The engine is created once at startup and reused across the entire application.
# ------------------------------------------------------------------------------
engine = create_async_engine(
    os.getenv("DATABASE_URL"),
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
)


# ------------------------------------------------------------------------------
# ✅ Async Session Factory
# ------------------------------------------------------------------------------
# `async_sessionmaker` is the factory that creates new DB sessions.
# Industry practice:
# - Never share sessions between requests.
# - Never store sessions globally.
# - Always create a new session per request (unit of work pattern).
#
# `expire_on_commit=False`:
# - Prevents SQLAlchemy from expiring objects after commit.
# - Common in APIs where returned objects must remain accessible after commit.
#
# `class_=AsyncSession`:
# - Ensures all sessions are fully async and non-blocking.
# ------------------------------------------------------------------------------
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    expire_on_commit=False,
    class_=AsyncSession,
)


# ------------------------------------------------------------------------------
# ✅ FastAPI Dependency: Provides a DB Session Per Request
# ------------------------------------------------------------------------------
# This function is injected into routes using `Depends(get_db)`.
#
# Industry-standard behavior:
# - Creates a new session for each incoming HTTP request.
# - Ensures proper cleanup using `async with` (context manager).
# - Guarantees the session is closed even if the request fails.
#
# Why this matters:
# - Prevents connection leaks.
# - Ensures isolation between requests.
# - Matches the "Unit of Work" pattern used in enterprise systems.
#
# The `yield` pattern is recommended by FastAPI for async dependencies.
# ------------------------------------------------------------------------------
async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        try:
            yield session   # Provide the session to the request handler
        finally:
            await session.close()  # Ensure cleanup (critical in async systems)
            


# ------------------------------------------------------------------------------
# ✅ Sync Engine (For Celery Background Workers)
# ------------------------------------------------------------------------------
# Celery workers use synchronous multiprocessing (pre-forking).
# They cannot natively share an asyncio event loop, so they require a standard, 
# blocking database connection.
sync_engine = create_engine(
    os.getenv("SYNC_DATABASE_URL"),
    pool_pre_ping=True, # Critical for long-running Celery workers to drop dead connections
    pool_size=5,
    max_overflow=10,
)


SyncSessionLocal = sessionmaker(
    autocommit=False, 
    autoflush=False, 
    bind=sync_engine
)