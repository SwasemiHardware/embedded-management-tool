import json
from typing import Any, Dict, List, Optional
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


router = APIRouter(prefix="/boms", tags=["BOMs"])


async def _sync_bom_refs_to_product(db: AsyncSession, product_id: str):
    """Sync all BOM refs to the product's attributes.bom_refs."""
    prod = await db.execute(
        text("SELECT attributes FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id},
    )
    prod_row = prod.fetchone()
    if not prod_row:
        return
    attrs = dict(prod_row._mapping["attributes"] or {})
    if isinstance(attrs.get("attributes"), dict):
        attrs = attrs["attributes"]

    boms_res = await db.execute(
        text("SELECT id FROM boms WHERE product_id = CAST(:pid AS UUID)"),
        {"pid": product_id},
    )
    bom_ids = [str(row[0]) for row in boms_res.fetchall()]

    if bom_ids:
        attrs["bom_refs"] = bom_ids
    else:
        attrs.pop("bom_refs", None)

    await db.execute(
        text("UPDATE products SET attributes = :attrs, updated_at = NOW() WHERE id = CAST(:pid AS UUID)"),
        {"attrs": json.dumps(attrs), "pid": product_id},
    )


class BOMCreate(BaseModel):
    product_id: Optional[str] = None
    name: str
    version: Optional[str] = "1.0"

class BOMUpdate(BaseModel):
    name: Optional[str] = None
    version: Optional[str] = None
    product_id: Optional[str] = None

class BOMItemCreate(BaseModel):
    component_id: Optional[str] = None
    quantity_required: int
    reference_designators: Optional[str] = None
    is_dnm: bool = False
    component_type_name: Optional[str] = None

class BOMItemUpdate(BaseModel):
    quantity_required: Optional[int] = None
    reference_designators: Optional[str] = None
    is_dnm: Optional[bool] = None

@router.get("/")
async def list_boms(db: AsyncSession = Depends(get_db)):
    result = await db.execute(text("""
        SELECT b.id, b.product_id, b.name, b.version, b.created_at, b.updated_at,
               p.name AS product_name
        FROM boms b
        LEFT JOIN products p ON b.product_id = p.id
        ORDER BY b.created_at DESC
    """))
    return [dict(row._mapping) for row in result.fetchall()]

@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_bom(payload: BOMCreate, db: AsyncSession = Depends(get_db)):
    if payload.product_id:
        prod_check = await db.execute(
            text("SELECT id FROM products WHERE id = CAST(:pid AS UUID)"),
            {"pid": payload.product_id}
        )
        if not prod_check.fetchone():
            raise HTTPException(status_code=404, detail="Product not found")

    query = text("""
        INSERT INTO boms (product_id, name, version)
        VALUES (CAST(:product_id AS UUID), :name, :version)
        RETURNING id, product_id, name, version, created_at, updated_at
    """)
    try:
        result = await db.execute(query, {
            "product_id": payload.product_id,
            "name": payload.name,
            "version": payload.version
        })
        row = dict(result.fetchone()._mapping)

        # Sync product's attributes.bom_refs when BOM is linked to a product
        if payload.product_id:
            await _sync_bom_refs_to_product(db, payload.product_id)

        await db.commit()
        return row
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/{bom_id}")
async def get_bom(bom_id: str, db: AsyncSession = Depends(get_db)):
    bom_res = await db.execute(
        text("""
            SELECT b.id, b.product_id, b.name, b.version, b.created_at, b.updated_at,
                   p.name AS product_name
            FROM boms b
            LEFT JOIN products p ON b.product_id = p.id
            WHERE b.id = CAST(:bid AS UUID)
        """),
        {"bid": bom_id}
    )
    bom_row = bom_res.fetchone()
    if not bom_row:
        raise HTTPException(status_code=404, detail="BOM not found")
    bom_data = dict(bom_row._mapping)

    # Fetch items with stock analysis
    items_res = await db.execute(
        text("""
            SELECT bi.id, bi.component_id, bi.quantity_required, bi.reference_designators, bi.is_dnm,
                   COALESCE(bi.component_type_name, t.name) AS component_type_name,
                   c.attributes AS component_attributes,
                   c.display_code,
                   COALESCE(
                        NULLIF(REGEXP_REPLACE(TRIM(c.attributes->>'Available Qty'), '[^0-9]', '', 'g'), '')::integer,
                        0
                    ) AS quantity_in_stock
            FROM bom_items bi
            LEFT JOIN components c ON bi.component_id = c.id
            LEFT JOIN component_types t ON c.type_id = t.id
            WHERE bi.bom_id = CAST(:bid AS UUID)
            ORDER BY c.display_code ASC NULLS LAST, bi.id ASC
        """),
        {"bid": bom_id}
    )
    rows = []
    for row in items_res.fetchall():
        d = dict(row._mapping)
        # component_attributes comes back as a dict from asyncpg
        attrs = d.get("component_attributes") or {}
        if isinstance(attrs, str):
            import json as _json
            attrs = _json.loads(attrs)
        d["component_attributes"] = attrs
        rows.append(d)
    bom_data["items"] = rows
    return bom_data

@router.put("/{bom_id}")
async def update_bom(bom_id: str, payload: BOMUpdate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(
        text("SELECT id, name, version FROM boms WHERE id = CAST(:bid AS UUID)"),
        {"bid": bom_id}
    )
    row = existing.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="BOM not found")

    data = dict(row._mapping)
    new_name = payload.name if payload.name is not None else data["name"]
    new_version = payload.version if payload.version is not None else data["version"]
    new_product_id = payload.product_id if payload.product_id is not None else data.get("product_id")

    old_product_id = data.get("product_id")

    query = text("""
        UPDATE boms SET name = :name, version = :version, product_id = CAST(:pid AS UUID), updated_at = NOW()
        WHERE id = CAST(:bid AS UUID)
        RETURNING id, product_id, name, version, created_at, updated_at
    """)
    try:
        result = await db.execute(query, {
            "bid": bom_id,
            "name": new_name,
            "version": new_version,
            "pid": new_product_id,
        })
        updated = dict(result.fetchone()._mapping)

        # Sync product's attributes.bom_refs when BOM's product_id changes
        if str(old_product_id) != str(new_product_id) if new_product_id else old_product_id:
            if old_product_id:
                await _sync_bom_refs_to_product(db, str(old_product_id))
            if new_product_id:
                await _sync_bom_refs_to_product(db, str(new_product_id))

        await db.commit()
        return updated
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

@router.delete("/{bom_id}")
async def delete_bom(bom_id: str, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(
        text("SELECT product_id FROM boms WHERE id = CAST(:bid AS UUID)"),
        {"bid": bom_id}
    )
    row = existing.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="BOM not found")
    product_id = row[0]
    await db.execute(
        text("DELETE FROM boms WHERE id = CAST(:bid AS UUID)"),
        {"bid": bom_id}
    )
    if product_id:
        await _sync_bom_refs_to_product(db, str(product_id))
    await db.commit()
    return {"message": "BOM deleted successfully"}


# --- BOM Items ---

def _derive_qty(quantity: int | None, refs: str | None) -> int:
    if refs:
        count = len([r for r in refs.split(",") if r.strip()])
        if count > 0:
            return count
    return quantity or 1


@router.post("/{bom_id}/items", status_code=status.HTTP_201_CREATED)
async def add_bom_item(bom_id: str, payload: BOMItemCreate, db: AsyncSession = Depends(get_db)):
    bom_check = await db.execute(text("SELECT id FROM boms WHERE id = CAST(:bid AS UUID)"), {"bid": bom_id})
    if not bom_check.fetchone():
        raise HTTPException(status_code=404, detail="BOM not found")

    if payload.component_id:
        comp_check = await db.execute(text("SELECT id FROM components WHERE id = CAST(:cid AS UUID)"), {"cid": payload.component_id})
        if not comp_check.fetchone():
            raise HTTPException(status_code=404, detail="Component not found")

    if not payload.is_dnm and not payload.component_id:
        raise HTTPException(status_code=400, detail="Component is required when not DNM")

    qty = _derive_qty(payload.quantity_required, payload.reference_designators)

    cid_val = payload.component_id if payload.component_id else "00000000-0000-0000-0000-000000000000"

    query = text("""
        INSERT INTO bom_items (bom_id, component_id, quantity_required, reference_designators, is_dnm, component_type_name)
        VALUES (CAST(:bid AS UUID),
                CASE WHEN :cid_raw = '00000000-0000-0000-0000-000000000000' THEN NULL ELSE CAST(:cid_raw AS UUID) END,
                :qty, :refs, :dnm, :type_name)
        RETURNING id, bom_id, component_id, quantity_required, reference_designators, is_dnm, component_type_name
    """)
    try:
        result = await db.execute(query, {
            "bid": bom_id,
            "cid_raw": cid_val,
            "qty": qty,
            "refs": payload.reference_designators,
            "dnm": payload.is_dnm,
            "type_name": payload.component_type_name,
        })
        await db.commit()
        
        # update bom's updated_at
        await db.execute(text("UPDATE boms SET updated_at = NOW() WHERE id = CAST(:bid AS UUID)"), {"bid": bom_id})
        await db.commit()
        
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

@router.put("/items/{item_id}")
async def update_bom_item(item_id: str, payload: BOMItemUpdate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(text("SELECT * FROM bom_items WHERE id = CAST(:iid AS UUID)"), {"iid": item_id})
    row = existing.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="BOM item not found")
    data = dict(row._mapping)

    new_refs = payload.reference_designators if payload.reference_designators is not None else data["reference_designators"]
    new_qty = _derive_qty(payload.quantity_required, new_refs)
    new_dnm = payload.is_dnm if payload.is_dnm is not None else data.get("is_dnm", False)

    query = text("""
        UPDATE bom_items 
        SET quantity_required = :qty, reference_designators = :refs, is_dnm = :dnm
        WHERE id = CAST(:iid AS UUID)
        RETURNING id, bom_id, component_id, quantity_required, reference_designators, is_dnm
    """)
    result = await db.execute(query, {
        "iid": item_id,
        "qty": new_qty,
        "refs": new_refs,
        "dnm": new_dnm
    })
    updated = dict(result.fetchone()._mapping)
    
    # update bom's updated_at
    await db.execute(text("UPDATE boms SET updated_at = NOW() WHERE id = CAST(:bid AS UUID)"), {"bid": updated["bom_id"]})
    await db.commit()
    
    return updated

@router.delete("/items/{item_id}")
async def delete_bom_item(item_id: str, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(text("SELECT bom_id FROM bom_items WHERE id = CAST(:iid AS UUID)"), {"iid": item_id})
    row = existing.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="BOM item not found")
    
    bom_id = row[0]

    await db.execute(text("DELETE FROM bom_items WHERE id = CAST(:iid AS UUID)"), {"iid": item_id})
    
    # update bom's updated_at
    await db.execute(text("UPDATE boms SET updated_at = NOW() WHERE id = CAST(:bid AS UUID)"), {"bid": bom_id})
    
    await db.commit()
    return {"message": "BOM item deleted successfully"}
