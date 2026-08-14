import hmac
import json
import hashlib
import secrets
import logging
import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional, Any
from pydantic import BaseModel
from fastapi import APIRouter, HTTPException, Depends, status, Response, Request
from fastapi.concurrency import run_in_threadpool
from jose import jwt, JWTError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
import bcrypt
import os
from user_agents import parse
from database.postgres_db import get_db
from Security.current_user import get_current_user
from core.jwt_utils import create_jwt
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



# ✅ Request model for login
class LoginRequest(BaseModel):
    username: str
    password: str


# ✅ Request model for signup
class SignupRequest(BaseModel):
    username: str
    password: str
    role: str = "user"


router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
async def login_web(
    data: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db)
):
    # 1. OPTIMIZED SQL LOOKUP
    # We select exactly what we need. This avoids loading any 
    # unnecessary relationships or metadata.
    sql = text("""
        SELECT 
            id, 
            username, 
            hashed_password, 
            role
        FROM users 
        WHERE username = :username
    """)
    
    result = await db.execute(sql, {"username": data.username})

    user = result.mappings().first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    
    # 2. PASSWORD VERIFICATION (Stays in threadpool)
    is_valid = await run_in_threadpool(
        bcrypt.checkpw,
        data.password.encode("utf-8"),
        user['hashed_password'].encode("utf-8"),
    )

    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid password",
        )

    # 3. TOKEN GENERATION
    # Use HMAC to hash tokens before storing them (Security Best Practice)
    refresh_token = secrets.token_urlsafe(48)
    token_hash = hmac.new(
        os.getenv("SERVER_SECRET").encode("utf-8"),
        refresh_token.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    # 4. STORE SESSION IN DB
    # We use raw SQL as per existing pattern. 
    # Expire in 1 day (standard industry TTL)
    sql_session = text("""
        INSERT INTO sessions (id, user_id, expires_at)
        VALUES (:id, :user_id, NOW() + INTERVAL '1 day' * :ttl_days)
    """)
    await db.execute(sql_session, {
        "id": token_hash,
        "user_id": user['id'],
        "ttl_days": int(os.getenv("REFRESH_TOKEN_TTL_SECONDS", 86400)) // 86400
    })
    await db.commit()


    # 6. ACCESS TOKEN (JWT)
    access_token = create_jwt(
        {
            "sub": str(user['id']),
            "username": user['username'],
            "role": user['role'],
        }
    )


    response.set_cookie(
        key=os.getenv("REFRESH_TOKEN_COOKIE_NAME"),
        value=refresh_token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=int(os.getenv("REFRESH_TOKEN_TTL_SECONDS", 86400)),
        path="/",
    )
    
    # 9. RETURN
    return {
        "message": "Login successful",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": str(user['id']),
            "username": user['username'],
            "role": user['role'],
        }
    }



@router.post("/refresh")
async def refresh_access_token(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    # 1. READ RAW REFRESH TOKEN FROM COOKIE
    refresh_token = request.cookies.get(os.getenv("REFRESH_TOKEN_COOKIE_NAME"))
    
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or expired session",
        )

    # 2. HASH THE REFRESH TOKEN (Industry Standard: only store hashes)
    token_hash = hmac.new(
        os.getenv("SERVER_SECRET").encode("utf-8"),
        refresh_token.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    # 3. VERIFY SESSION IN DB
    # We join with users to get exactly what we need for the new JWT
    sql_session = text("""
        SELECT 
            s.user_id, 
            u.username, 
            u.role 
        FROM sessions s
        JOIN users u ON s.user_id = u.id
        WHERE s.id = :token_hash AND s.expires_at > NOW() AND s.is_active = true
    """)
    result = await db.execute(sql_session, {"token_hash": token_hash})
    session_data = result.mappings().first()

    if not session_data:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session not found or expired",
        )

    # 4. ROTATE REFRESH TOKEN (Session Security Pattern)
    # This prevents replay attacks by invalidating the old token
    new_refresh_token = secrets.token_urlsafe(48)
    new_token_hash = hmac.new(
        os.getenv("SERVER_SECRET").encode("utf-8"),
        new_refresh_token.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    
    # 5. UPDATE SESSION IN DB
    sql_update = text("""
        UPDATE sessions 
        SET id = :new_id, expires_at = NOW() + INTERVAL '1 day' * :ttl_days
        WHERE id = :old_id
    """)
    await db.execute(sql_update, {
        "new_id": new_token_hash,
        "old_id": token_hash,
        "ttl_days": int(os.getenv("REFRESH_TOKEN_TTL_SECONDS", 86400)) // 86400
    })
    await db.commit()

    # 6. SET NEW REFRESH COOKIE
    response.set_cookie(
        key=os.getenv("REFRESH_TOKEN_COOKIE_NAME"),
        value=new_refresh_token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=int(os.getenv("REFRESH_TOKEN_TTL_SECONDS", 86400)),
        path="/",
    )

    # 7. ISSUE NEW ACCESS TOKEN
    access_token = create_jwt(
        {
            "sub": str(session_data['user_id']),
            "username": session_data['username'],
            "role": session_data['role'],
        }
    )

    # 8. RETURN
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": str(session_data['user_id']),
            "username": session_data['username'],
            "role": session_data['role'],
        }
    }




@router.post("/signup")
async def signup_web(
    data: SignupRequest,
    db: AsyncSession = Depends(get_db)
):
    # 1. OPTIMIZED SQL LOOKUP (Check if user exists)
    check_sql = text("SELECT id FROM users WHERE username = :username")
    existing_user_res = await db.execute(check_sql, {"username": data.username})
    if existing_user_res.mappings().first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already registered"
        )

    # 2. PASSWORD HASHING (Stays in threadpool)
    hashed_password = await run_in_threadpool(
        bcrypt.hashpw,
        data.password.encode("utf-8"),
        bcrypt.gensalt()
    )
    hashed_password_str = hashed_password.decode("utf-8")

    # 3. INSERT USER
    new_user_id = str(uuid.uuid4())
    insert_sql = text("""
        INSERT INTO users (id, username, hashed_password, role)
        VALUES (:id, :username, :hashed_password, :role)
        RETURNING id, username, role
    """)
    
    try:
        result = await db.execute(insert_sql, {
            "id": new_user_id,
            "username": data.username,
            "hashed_password": hashed_password_str,
            "role": data.role
        })
        await db.commit()
        new_user = result.mappings().first()
    except Exception as e:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error during signup: {str(e)}"
        )

    # 4. RETURN
    return {
        "message": "User created successfully",
        "user": {
            "id": str(new_user['id']),
            "username": new_user['username'],
            "role": new_user['role']
        }
    }



# ------------------------
# Logout
# ------------------------
@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
):

    # 1. DELETE SESSION FROM DB
    refresh_token = request.cookies.get(os.getenv("REFRESH_TOKEN_COOKIE_NAME"))
    if refresh_token:
        # Securely hash the incoming token to find the database record
        token_hash = hmac.new(
            os.getenv("SERVER_SECRET").encode("utf-8"),
            refresh_token.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        
        sql_logout = text("DELETE FROM sessions WHERE id = :token_hash")
        await db.execute(sql_logout, {"token_hash": token_hash})
        await db.commit()

    # 2. CLEAR COOKIE
    response.delete_cookie(
        key=os.getenv("REFRESH_TOKEN_COOKIE_NAME"),
        path="/",
    )

    return {"message": "Logged out successfully"}


@router.get("/me")
async def get_current_user_profile(
    current_user: Any = Depends(get_current_user),
):
    return {
        "user": {
            "id": str(current_user['id']),
            "username": current_user['username'],
            "role": current_user['role'],
        }
    }


# ✅ Request model for updating profile
class UpdateProfileRequest(BaseModel):
    current_password: str
    new_username: Optional[str] = None
    new_password: Optional[str] = None


@router.put("/me")
async def update_profile(
    data: UpdateProfileRequest,
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
):
    is_valid = await run_in_threadpool(
        bcrypt.checkpw,
        data.current_password.encode("utf-8"),
        current_user['hashed_password'].encode("utf-8"),
    )
    if not is_valid:
        raise HTTPException(status_code=403, detail="Current password is incorrect")

    if data.new_username:
        check_sql = text("SELECT id FROM users WHERE username = :username AND id != :uid")
        existing = await db.execute(check_sql, {"username": data.new_username, "uid": current_user['id']})
        if existing.mappings().first():
            raise HTTPException(status_code=400, detail="Username already taken")
        update_sql = text("UPDATE users SET username = :username, updated_at = NOW() WHERE id = :id")
        await db.execute(update_sql, {"username": data.new_username, "id": current_user['id']})

    if data.new_password:
        hashed = await run_in_threadpool(bcrypt.hashpw, data.new_password.encode("utf-8"), bcrypt.gensalt())
        update_sql = text("UPDATE users SET hashed_password = :pw, updated_at = NOW() WHERE id = :id")
        await db.execute(update_sql, {"pw": hashed.decode("utf-8"), "id": current_user['id']})

    await db.commit()

    result = await db.execute(text("SELECT id, username, role FROM users WHERE id = :id"), {"id": current_user['id']})
    updated = result.mappings().first()

    access_token = create_jwt({
        "sub": str(updated['id']),
        "username": updated['username'],
        "role": updated['role'],
    })

    return {
        "message": "Profile updated",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": str(updated['id']),
            "username": updated['username'],
            "role": updated['role'],
        }
    }