import logging
import uuid
from typing import Any
from pydantic import BaseModel
from fastapi import APIRouter, HTTPException, Depends, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
import bcrypt
from database.postgres_db import get_db
from Security.current_user import get_current_user, get_admin_user
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/settings", tags=["settings"])


# ------------------------------------------------------------------------------
# GET /api/settings — get all app config (any authenticated user)
# ------------------------------------------------------------------------------
@router.get("")
async def get_settings(
    db: AsyncSession = Depends(get_db),
    _current_user: Any = Depends(get_current_user),
):
    result = await db.execute(text("SELECT key, value, description FROM app_config ORDER BY key"))
    rows = result.mappings().all()

    # Exclude GitHub-related keys — app data is stored locally, never sent to GitHub
    config = {
        row['key']: {"value": row['value'], "description": row['description']}
        for row in rows
        if row['key'] != 'github_repo_url'
    }

    return {"config": config}


# ------------------------------------------------------------------------------
# PUT /api/settings — update config values (admin only)
# ------------------------------------------------------------------------------
class UpdateConfigRequest(BaseModel):
    config: dict[str, str]  # key → value


@router.put("")
async def update_settings(
    data: UpdateConfigRequest,
    db: AsyncSession = Depends(get_db),
    _admin: Any = Depends(get_admin_user),
):
    for key, value in data.config.items():
        if key == "github_repo_url":
            continue
        await db.execute(
            text("UPDATE app_config SET value = :value, updated_at = NOW() WHERE key = :key"),
            {"key": key, "value": value},
        )
    await db.commit()

    result = await db.execute(text("SELECT key, value, description FROM app_config ORDER BY key"))
    rows = result.mappings().all()
    config = {
        row['key']: {"value": row['value'], "description": row['description']}
        for row in rows
        if row['key'] != 'github_repo_url'
    }
    return {"message": "Settings updated", "config": config}


# ------------------------------------------------------------------------------
# POST /api/settings/create-user — admin creates a new user
# ------------------------------------------------------------------------------
class CreateUserRequest(BaseModel):
    username: str
    password: str
    role: str = "user"


@router.post("/create-user")
async def create_user(
    data: CreateUserRequest,
    db: AsyncSession = Depends(get_db),
    _admin: Any = Depends(get_admin_user),
):
    valid_roles = {"user", "admin", "super_admin", "manager", "viewer"}
    if data.role not in valid_roles:
        raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of: {', '.join(sorted(valid_roles))}")

    check_sql = text("SELECT id FROM users WHERE username = :username")
    existing = await db.execute(check_sql, {"username": data.username})
    if existing.mappings().first():
        raise HTTPException(status_code=400, detail="Username already exists")

    hashed = await run_in_threadpool(bcrypt.hashpw, data.password.encode("utf-8"), bcrypt.gensalt())
    user_id = str(uuid.uuid4())
    insert_sql = text("""
        INSERT INTO users (id, username, hashed_password, role)
        VALUES (:id, :username, :hashed_password, :role)
        RETURNING id, username, role
    """)
    try:
        result = await db.execute(insert_sql, {
            "id": user_id,
            "username": data.username,
            "hashed_password": hashed.decode("utf-8"),
            "role": data.role,
        })
        await db.commit()
        new_user = result.mappings().first()
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to create user: {str(e)}")

    return {
        "message": "User created successfully",
        "user": {
            "id": str(new_user['id']),
            "username": new_user['username'],
            "role": new_user['role'],
        }
    }
