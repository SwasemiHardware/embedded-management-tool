from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from database.postgres_db import get_db
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



# ------------------------------------------------------------------------------
# Schemas
# ------------------------------------------------------------------------------
class TypeAttributeCreate(BaseModel):
    type_id: str
    attribute_id: str
    is_required: bool = False
    sort_order: int = 0


class TypeAttributeUpdate(BaseModel):
    is_required: bool = False
    sort_order: int = 0


# ------------------------------------------------------------------------------
# Router
# ------------------------------------------------------------------------------
router = APIRouter(prefix="/type-attributes", tags=["Type Attributes"])


@router.post("/", status_code=status.HTTP_201_CREATED)
async def link_attribute(payload: TypeAttributeCreate, db: AsyncSession = Depends(get_db)):
    """Attach an attribute to a component type."""
    query = text("""
        INSERT INTO component_type_attributes (type_id, attribute_id, is_required, sort_order)
        VALUES (CAST(:type_id AS UUID), CAST(:attribute_id AS UUID), :is_required, :sort_order)
        RETURNING id, type_id, attribute_id, is_required, sort_order;
    """)
    try:
        result = await db.execute(query, {
            "type_id":      payload.type_id,
            "attribute_id": payload.attribute_id,
            "is_required":  payload.is_required,
            "sort_order":   payload.sort_order,
        })
        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=f"Could not link attribute: {str(e)}")


@router.get("/{type_id}")
async def get_type_attributes(type_id: str, db: AsyncSession = Depends(get_db)):
    """Get all attributes assigned to a component type, ordered by sort_order."""
    result = await db.execute(
        text("""
            SELECT
                ta.id          AS link_id,
                ta.is_required,
                ta.sort_order,
                a.id, a.slug, a.display_name, a.description,
                a.data_type, a.default_unit, a.is_global, a.options
            FROM component_type_attributes ta
            JOIN attributes a ON ta.attribute_id = a.id
            WHERE ta.type_id = CAST(:type_id AS UUID)
            ORDER BY ta.sort_order ASC
        """),
        {"type_id": type_id}
    )
    return [dict(row._mapping) for row in result.fetchall()]


@router.put("/{link_id}")
async def update_link(link_id: str, payload: TypeAttributeUpdate, db: AsyncSession = Depends(get_db)):
    """Update is_required or sort_order for an existing type-attribute link."""
    query = text("""
        UPDATE component_type_attributes
        SET is_required = :is_required, sort_order = :sort_order
        WHERE id = CAST(:link_id AS UUID)
        RETURNING id, type_id, attribute_id, is_required, sort_order;
    """)
    try:
        result = await db.execute(query, {
            "link_id":     link_id,
            "is_required": payload.is_required,
            "sort_order":  payload.sort_order,
        })
        await db.commit()
        row = result.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Type-attribute link not found")
        return dict(row._mapping)
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/{link_id}")
async def unlink_attribute(link_id: str, db: AsyncSession = Depends(get_db)):
    """Remove an attribute from a component type."""
    try:
        result = await db.execute(
            text("DELETE FROM component_type_attributes WHERE id = CAST(:link_id AS UUID)"),
            {"link_id": link_id}
        )
        await db.commit()
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Type-attribute link not found")
        return {"message": "Attribute unlinked from type", "id": link_id}
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
