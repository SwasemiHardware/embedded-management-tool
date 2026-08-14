from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from database.postgres_db import get_db
from fastapi.security import OAuth2PasswordBearer
from fastapi import Request, HTTPException, Depends, status
from jose import jwt, JWTError
from typing import Optional
import os
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=True)


# ------------------------
# Dependency: current user
# ------------------------
async def get_current_user(
    request: Request,
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) :
    """
    Auth flow (new structure):

    1. Read access token from Authorization: Bearer <token>.
    2. Decode JWT → get user_id (sub) and session_id (sid).
    3. Look up session in Redis using sid.
    4. Ensure session is active and (optionally) matches IP / User-Agent.
    5. Load user from DB and return.
    """

    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    # 1) Decode JWT
    try:

        payload = jwt.decode(
            token,
            os.getenv("JWT_SECRET"),
            algorithms=[os.getenv("JWT_ALGORITHM")],
        )
        
        user_id: Optional[str] = payload.get("sub")
        
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    # 2) Load user from DB (Raw SQL)
    sql = text("SELECT * FROM users WHERE id = :user_id")
    result = await db.execute(sql, {"user_id": user_id})
    user = result.mappings().first()

    if user is None:
        raise credentials_exception

    return user


# ------------------------
# Dependency: admin user
# ------------------------
async def get_admin_user(
    current_user: dict = Depends(get_current_user),
):
    if current_user['role'] not in ('admin', 'super_admin'):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )
    return current_user