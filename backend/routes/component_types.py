import json
import re
from typing import Optional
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
class ComponentTypeCreate(BaseModel):
    name: str


class FieldDefinition(BaseModel):
    name: str
    type: str
    required: bool = False
    options: list = []
    default_unit: str = ""


class ComponentTypeSync(BaseModel):
    name: str
    field_definitions: list[FieldDefinition] = []


# ------------------------------------------------------------------------------
# Router
# ------------------------------------------------------------------------------
router = APIRouter(prefix="/component-types", tags=["Component Types"])


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_type(payload: ComponentTypeCreate, db: AsyncSession = Depends(get_db)):
    query = text("""
        INSERT INTO component_types (name)
        VALUES (:name)
        RETURNING id, name, created_at, updated_at;
    """)
    try:
        result = await db.execute(query, {"name": payload.name})
        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=f"Could not create component type: {str(e)}")


@router.get("/")
async def list_types(db: AsyncSession = Depends(get_db)):
    query = text("""
        SELECT id, name, created_at, updated_at 
        FROM component_types 
        ORDER BY created_at DESC
    """)
    result = await db.execute(query)
    return [dict(row._mapping) for row in result.fetchall()]


@router.get("/{type_id}")
async def get_type(type_id: str, db: AsyncSession = Depends(get_db)):
    # Fetch the type
    type_result = await db.execute(
        text("SELECT id, name, created_at, updated_at FROM component_types WHERE id = CAST(:tid AS UUID)"),
        {"tid": type_id}
    )
    row = type_result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Component type not found")

    # Fetch linked attributes via type_attributes join
    attr_result = await db.execute(
        text("""
            SELECT
                ta.id        AS link_id,
                ta.is_required,
                ta.sort_order,
                a.id, a.slug, a.display_name, a.description,
                a.data_type, a.default_unit, a.is_global, a.options
            FROM component_type_attributes ta
            JOIN attributes a ON ta.attribute_id = a.id
            WHERE ta.type_id = CAST(:tid AS UUID)
            ORDER BY ta.sort_order ASC
        """),
        {"tid": type_id}
    )
    data = dict(row._mapping)
    data["attributes"] = [dict(r._mapping) for r in attr_result.fetchall()]
    return data


@router.put("/{type_id}")
async def update_type(type_id: str, payload: ComponentTypeCreate, db: AsyncSession = Depends(get_db)):
    query = text("""
        UPDATE component_types 
        SET name = :name, updated_at = NOW()
        WHERE id = CAST(:tid AS UUID)
        RETURNING id, name, created_at, updated_at;
    """)
    try:
        result = await db.execute(query, {"tid": type_id, "name": payload.name})
        await db.commit()
        row = result.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Component type not found")
        return dict(row._mapping)
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/{type_id}/sync")
async def sync_type(type_id: str, payload: ComponentTypeSync, db: AsyncSession = Depends(get_db)):
    """Update type name and sync field definitions — creates/updates/deletes attributes and links."""

    # 1. Verify type exists & update name
    update_query = text("""
        UPDATE component_types SET name = :name, updated_at = NOW()
        WHERE id = CAST(:tid AS UUID)
        RETURNING id
    """)
    result = await db.execute(update_query, {"tid": type_id, "name": payload.name})
    if not result.fetchone():
        raise HTTPException(status_code=404, detail="Component type not found")

    # 2. Load existing type-attribute links
    existing = await db.execute(
        text("""
            SELECT ta.id AS link_id, ta.attribute_id, a.slug
            FROM component_type_attributes ta
            JOIN attributes a ON ta.attribute_id = a.id
            WHERE ta.type_id = CAST(:tid AS UUID)
        """),
        {"tid": type_id},
    )
    existing_links = {}
    for row in existing.fetchall():
        existing_links[str(row.attribute_id)] = dict(row._mapping)

    processed_attr_ids = set()

    # 3. Process each field definition
    for idx, field in enumerate(payload.field_definitions):
        slug = field.name.lower().replace(" ", "_").replace("-", "_")
        slug = re.sub(r"[^a-z0-9_]", "", slug)
        if not slug:
            slug = f"field_{idx}"

        # Check if attribute with this slug already exists
        attr_check = await db.execute(
            text("SELECT id FROM attributes WHERE slug = :slug"),
            {"slug": slug},
        )
        row = attr_check.fetchone()

        if row:
            attr_id = str(row[0])
            await db.execute(
                text("""
                    UPDATE attributes
                    SET display_name = :name, data_type = :type,
                        options = :options, default_unit = :default_unit, is_global = false
                    WHERE id = CAST(:aid AS UUID)
                """),
                {
                    "aid": attr_id, "name": field.name, "type": field.type,
                    "options": json.dumps(field.options or []),
                    "default_unit": field.default_unit or None,
                },
            )
        else:
            result = await db.execute(
                text("""
                    INSERT INTO attributes (slug, display_name, data_type, options, default_unit, is_global)
                    VALUES (:slug, :name, :type, :options, :default_unit, false)
                    RETURNING id
                """),
                {
                    "slug": slug, "name": field.name, "type": field.type,
                    "options": json.dumps(field.options or []),
                    "default_unit": field.default_unit or None,
                },
            )
            attr_id = str(result.fetchone()[0])

        processed_attr_ids.add(attr_id)

        # Upsert type-attribute link
        link_check = await db.execute(
            text("""
                SELECT id FROM component_type_attributes
                WHERE type_id = CAST(:tid AS UUID) AND attribute_id = CAST(:aid AS UUID)
            """),
            {"tid": type_id, "aid": attr_id},
        )
        existing_link = link_check.fetchone()

        if existing_link:
            await db.execute(
                text("""
                    UPDATE component_type_attributes
                    SET is_required = :required, sort_order = :sort_order
                    WHERE id = CAST(:lid AS UUID)
                """),
                {"lid": existing_link[0], "required": field.required, "sort_order": idx},
            )
        else:
            await db.execute(
                text("""
                    INSERT INTO component_type_attributes (type_id, attribute_id, is_required, sort_order)
                    VALUES (CAST(:tid AS UUID), CAST(:aid AS UUID), :required, :sort_order)
                """),
                {"tid": type_id, "aid": attr_id, "required": field.required, "sort_order": idx},
            )

    # 4. Remove links for attributes no longer in the field list
    for attr_id, link_data in existing_links.items():
        if attr_id not in processed_attr_ids:
            await db.execute(
                text("""
                    DELETE FROM component_type_attributes
                    WHERE type_id = CAST(:tid AS UUID) AND attribute_id = CAST(:aid AS UUID)
                """),
                {"tid": type_id, "aid": attr_id},
            )

    await db.commit()

    # 5. Return full type with attributes (same shape as GET /{type_id})
    type_result = await db.execute(
        text("SELECT id, name, created_at, updated_at FROM component_types WHERE id = CAST(:tid AS UUID)"),
        {"tid": type_id},
    )
    type_row = type_result.fetchone()
    attr_result = await db.execute(
        text("""
            SELECT
                ta.id        AS link_id,
                ta.is_required,
                ta.sort_order,
                a.id, a.slug, a.display_name, a.description,
                a.data_type, a.default_unit, a.is_global, a.options
            FROM component_type_attributes ta
            JOIN attributes a ON ta.attribute_id = a.id
            WHERE ta.type_id = CAST(:tid AS UUID)
            ORDER BY ta.sort_order ASC
        """),
        {"tid": type_id},
    )
    data = dict(type_row._mapping)
    data["attributes"] = [dict(r._mapping) for r in attr_result.fetchall()]
    return data


@router.delete("/{type_id}")
async def delete_type(type_id: str, db: AsyncSession = Depends(get_db)):
    try:
        result = await db.execute(
            text("DELETE FROM component_types WHERE id = CAST(:tid AS UUID)"),
            {"tid": type_id}
        )
        await db.commit()
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Component type not found")
        return {"message": "Component type deleted successfully", "id": type_id}
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))