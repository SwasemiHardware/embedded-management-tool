from pydantic import BaseModel
from typing import Optional, List, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from database.postgres_db import get_db
import json
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



# ------------------------------------------------------------------------------
# Schemas
# ------------------------------------------------------------------------------
class AttributeCreate(BaseModel):
    slug: str                            # machine key  e.g. "resistance"
    display_name: str                    # human label  e.g. "Resistance"
    description: Optional[str] = None
    data_type: str                       # "number" | "text" | "boolean" | "select"
    default_unit: Optional[str] = None   # e.g. "Ohm", "V", "A"
    is_global: bool = True
    options: Optional[List[Any]] = []    # for select type: ["NPN", "PNP"]


# ------------------------------------------------------------------------------
# Router
# ------------------------------------------------------------------------------
router = APIRouter(prefix="/attributes", tags=["Attributes"])


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_attribute(payload: AttributeCreate, db: AsyncSession = Depends(get_db)):
    options_json = json.dumps(payload.options or [])
    query = text("""
        INSERT INTO attributes (slug, display_name, description, data_type, default_unit, is_global, options)
        VALUES (:slug, :display_name, :description, :data_type, :default_unit, :is_global, :options)
        RETURNING id, slug, display_name, description, data_type, default_unit, is_global, options, created_at;
    """)
    try:
        result = await db.execute(query, {
            "slug":         payload.slug,
            "display_name": payload.display_name,
            "description":  payload.description,
            "data_type":    payload.data_type,
            "default_unit": payload.default_unit,
            "is_global":    payload.is_global,
            "options":      options_json,
        })
        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=f"Could not create attribute: {str(e)}")


@router.get("/")
async def list_attributes(db: AsyncSession = Depends(get_db)):
    query = text("""
        SELECT id, slug, display_name, description, data_type,
               default_unit, is_global, options, created_at
        FROM attributes
        ORDER BY display_name ASC
    """)
    result = await db.execute(query)
    return [dict(row._mapping) for row in result.fetchall()]


@router.get("/{attribute_id}")
async def get_attribute(attribute_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT id, slug, display_name, description, data_type,
                   default_unit, is_global, options, created_at
            FROM attributes WHERE id = CAST(:aid AS UUID)
        """),
        {"aid": attribute_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Attribute not found")
    return dict(row._mapping)


@router.put("/{attribute_id}")
async def update_attribute(attribute_id: str, payload: AttributeCreate, db: AsyncSession = Depends(get_db)):
    options_json = json.dumps(payload.options or [])
    query = text("""
        UPDATE attributes
        SET slug         = :slug,
            display_name = :display_name,
            description  = :description,
            data_type    = :data_type,
            default_unit = :default_unit,
            is_global    = :is_global,
            options      = :options
        WHERE id = CAST(:aid AS UUID)
        RETURNING id, slug, display_name, description, data_type,
                  default_unit, is_global, options, created_at;
    """)
    try:
        result = await db.execute(query, {
            "aid":          attribute_id,
            "slug":         payload.slug,
            "display_name": payload.display_name,
            "description":  payload.description,
            "data_type":    payload.data_type,
            "default_unit": payload.default_unit,
            "is_global":    payload.is_global,
            "options":      options_json,
        })
        await db.commit()
        row = result.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Attribute not found")
        return dict(row._mapping)
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/{attribute_id}")
async def delete_attribute(attribute_id: str, db: AsyncSession = Depends(get_db)):
    try:
        result = await db.execute(
            text("DELETE FROM attributes WHERE id = CAST(:aid AS UUID)"),
            {"aid": attribute_id}
        )
        await db.commit()
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Attribute not found")
        return {"message": "Attribute deleted successfully", "id": attribute_id}
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
