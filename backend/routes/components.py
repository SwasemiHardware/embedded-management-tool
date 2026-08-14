from pydantic import BaseModel
from typing import Dict, Any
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
class ComponentCreate(BaseModel):
    type_id: str
    # Dynamic JSONB bucket — keys match the attribute slugs defined for this type
    # e.g. {"resistance": "10k", "tolerance": "5%", "power_rating": "0.25W"}
    attributes: Dict[str, Any]


class ComponentUpdate(BaseModel):
    attributes: Dict[str, Any]


# ------------------------------------------------------------------------------
# Router
# ------------------------------------------------------------------------------
router = APIRouter(prefix="/components", tags=["Components"])


def _parse_unit_price(attributes: dict) -> float | None:
    raw = attributes.get("vendor_unit_price")
    if raw is not None and raw != "":
        try:
            return float(raw)
        except (TypeError, ValueError):
            pass

    for key, val in attributes.items():
        tiers = val
        if isinstance(tiers, str) and tiers.startswith("["):
            try:
                tiers = json.loads(tiers)
            except json.JSONDecodeError:
                continue
        if not isinstance(tiers, list):
            continue
        for tier in tiers:
            if not isinstance(tier, dict):
                continue
            price = tier.get("price")
            if price not in (None, ""):
                try:
                    return float(price)
                except (TypeError, ValueError):
                    continue
    return None


async def _sync_vendor_from_attributes(
    db: AsyncSession,
    component_id: str,
    type_id: str,
    attributes: dict,
) -> None:
    """Sync vendor-type attribute values and pricing into component_vendors."""
    result = await db.execute(
        text("""
            SELECT a.slug
            FROM component_type_attributes ta
            JOIN attributes a ON ta.attribute_id = a.id
            WHERE ta.type_id = CAST(:tid AS UUID) AND a.data_type = 'vendor'
        """),
        {"tid": type_id},
    )
    vendor_slugs = [row[0] for row in result.fetchall()]
    if not vendor_slugs:
        return

    vendor_id = None
    for slug in vendor_slugs:
        raw = attributes.get(slug)
        if raw:
            vendor_id = str(raw)
            break

    if not vendor_id:
        return

    vend = await db.execute(
        text("SELECT id FROM vendors WHERE id = CAST(:vid AS UUID)"),
        {"vid": vendor_id},
    )
    if not vend.fetchone():
        return

    part_number = attributes.get("vendor_part_number") or None
    part_link = attributes.get("part_link") or None
    unit_price = _parse_unit_price(attributes)
    pricing_tiers_raw = attributes.get("vendor_pricing_tiers")
    if isinstance(pricing_tiers_raw, str) and pricing_tiers_raw.startswith("["):
        try:
            pricing_tiers = json.loads(pricing_tiers_raw)
        except json.JSONDecodeError:
            pricing_tiers = []
    else:
        pricing_tiers = pricing_tiers_raw if isinstance(pricing_tiers_raw, list) else []
    currency = attributes.get("vendor_currency") or "INR"
    min_order_qty = attributes.get("vendor_min_order_qty") or 1
    lead_time_days = attributes.get("vendor_lead_time_days")
    notes = attributes.get("vendor_notes") or None

    try:
        min_order_qty = int(min_order_qty) if min_order_qty not in (None, "") else 1
    except (TypeError, ValueError):
        min_order_qty = 1

    try:
        lead_time_days = int(lead_time_days) if lead_time_days not in (None, "") else None
    except (TypeError, ValueError):
        lead_time_days = None

    pricing_tiers_json = json.dumps(pricing_tiers) if pricing_tiers else "[]"

    await db.execute(
        text("UPDATE component_vendors SET is_preferred = FALSE WHERE component_id = CAST(:cid AS UUID)"),
        {"cid": component_id},
    )

    existing = await db.execute(
        text("""
            SELECT id FROM component_vendors
            WHERE component_id = CAST(:cid AS UUID) AND vendor_id = CAST(:vid AS UUID)
        """),
        {"cid": component_id, "vid": vendor_id},
    )
    if existing.fetchone():
        await db.execute(
            text("""
                UPDATE component_vendors
                SET is_preferred = TRUE,
                    vendor_part_number = :vendor_part_number,
                    part_link = :part_link,
                    unit_price = :unit_price,
                    pricing_tiers = CAST(:pricing_tiers AS jsonb),
                    currency = :currency,
                    min_order_qty = :min_order_qty,
                    lead_time_days = :lead_time_days,
                    notes = :notes,
                    updated_at = NOW()
                WHERE component_id = CAST(:cid AS UUID) AND vendor_id = CAST(:vid AS UUID)
            """),
            {
                "cid": component_id,
                "vid": vendor_id,
                "vendor_part_number": part_number,
                "part_link": part_link,
                "unit_price": unit_price,
                "pricing_tiers": pricing_tiers_json,
                "currency": currency,
                "min_order_qty": min_order_qty,
                "lead_time_days": lead_time_days,
                "notes": notes,
            },
        )
    else:
        await db.execute(
            text("""
                INSERT INTO component_vendors
                    (component_id, vendor_id, vendor_part_number, part_link, unit_price,
                     currency, min_order_qty, lead_time_days, notes, pricing_tiers, is_preferred)
                VALUES
                    (CAST(:cid AS UUID), CAST(:vid AS UUID), :vendor_part_number, :part_link,
                     :unit_price, :currency, :min_order_qty, :lead_time_days, :notes, CAST(:pricing_tiers AS jsonb), TRUE)
            """),
            {
                "cid": component_id,
                "vid": vendor_id,
                "vendor_part_number": part_number,
                "part_link": part_link,
                "unit_price": unit_price,
                "pricing_tiers": pricing_tiers_json,
                "currency": currency,
                "min_order_qty": min_order_qty,
                "lead_time_days": lead_time_days,
                "notes": notes,
            },
        )


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_component(payload: ComponentCreate, db: AsyncSession = Depends(get_db)):
    # Verify component type exists and get its name
    type_row = await db.execute(
        text("SELECT id, name FROM component_types WHERE id = CAST(:tid AS UUID)"),
        {"tid": payload.type_id}
    )
    type_data = type_row.fetchone()
    if not type_data:
        raise HTTPException(status_code=404, detail="Component type not found")

    type_abbrev = type_data._mapping["name"][:4].upper()

    # Generate sequential display_code per type
    last = await db.execute(
        text("""
            SELECT MAX(CAST(RIGHT(display_code, 4) AS INTEGER)) AS max_seq
            FROM components
            WHERE type_id = CAST(:tid AS UUID)
        """),
        {"tid": payload.type_id}
    )
    max_seq = last.fetchone()._mapping["max_seq"] or 0
    next_seq = max_seq + 1
    display_code = f"{type_abbrev}{next_seq:04d}"

    query = text("""
        INSERT INTO components (type_id, attributes, display_code)
        VALUES (CAST(:type_id AS UUID), :attributes, :display_code)
        RETURNING id, type_id, attributes, display_code, created_at, updated_at;
    """)
    try:
        result = await db.execute(query, {
            "type_id":      payload.type_id,
            "attributes":   json.dumps(payload.attributes),
            "display_code": display_code,
        })
        row = result.fetchone()
        component_id = str(row._mapping["id"])
        await _sync_vendor_from_attributes(db, component_id, payload.type_id, payload.attributes)
        await db.commit()
        return dict(row._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/")
async def list_components(db: AsyncSession = Depends(get_db)):
    result = await db.execute(text("""
        SELECT c.id, c.type_id, c.attributes, c.display_code, c.created_at, c.updated_at,
               t.name AS type_name,
               v.name  AS preferred_vendor_name,
               cv.unit_price AS preferred_unit_price,
               cv.currency   AS preferred_currency,
               cv.pricing_tiers AS preferred_pricing_tiers,
               cv.part_link    AS preferred_part_link,
               cv.vendor_part_number AS preferred_vendor_part_number,
               COALESCE(
                   (SELECT jsonb_object_agg(cd.file_category, true)
                    FROM component_documents cd
                    WHERE cd.component_id = c.id),
                   '{}'::jsonb
               ) AS file_categories
        FROM components c
        JOIN component_types t ON c.type_id = t.id
        LEFT JOIN component_vendors cv ON cv.component_id = c.id AND cv.is_preferred = TRUE
        LEFT JOIN vendors v ON v.id = cv.vendor_id
        ORDER BY c.created_at DESC
    """))
    return [dict(row._mapping) for row in result.fetchall()]


@router.get("/{component_id}")
async def get_component(component_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT c.id, c.type_id, c.attributes, c.display_code, c.created_at, c.updated_at,
                   t.name AS type_name
            FROM components c
            JOIN component_types t ON c.type_id = t.id
            WHERE c.id = CAST(:cid AS UUID)
        """),
        {"cid": component_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Component not found")
    return dict(row._mapping)


@router.put("/{component_id}")
async def update_component(component_id: str, payload: ComponentUpdate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(
        text("SELECT type_id FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": component_id},
    )
    existing_row = existing.fetchone()
    if not existing_row:
        raise HTTPException(status_code=404, detail="Component not found")
    type_id = str(existing_row._mapping["type_id"])

    query = text("""
        UPDATE components
        SET attributes = :attributes, updated_at = NOW()
        WHERE id = CAST(:cid AS UUID)
        RETURNING id, type_id, attributes, display_code, created_at, updated_at;
    """)
    try:
        result = await db.execute(query, {
            "cid":        component_id,
            "attributes": json.dumps(payload.attributes),
        })
        row = result.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Component not found")
        await _sync_vendor_from_attributes(db, component_id, type_id, payload.attributes)
        await db.commit()
        return dict(row._mapping)
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/{component_id}")
async def delete_component(component_id: str, db: AsyncSession = Depends(get_db)):
    try:
        result = await db.execute(
            text("DELETE FROM components WHERE id = CAST(:cid AS UUID)"),
            {"cid": component_id}
        )
        await db.commit()
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Component not found")
        return {"message": "Component deleted successfully", "id": component_id}
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))

        
@router.get("/{component_id}/products")
async def get_component_products(component_id: str, db: AsyncSession = Depends(get_db)):
    """Get all products that use this component via BOMs"""
    result = await db.execute(
        text("""
            SELECT DISTINCT p.id, p.name, p.display_code
            FROM products p
            JOIN boms b ON b.product_id = p.id
            JOIN bom_items bi ON bi.bom_id = b.id
            WHERE bi.component_id = CAST(:cid AS UUID)
            ORDER BY p.name
        """),
        {"cid": component_id}
    )
    products = [dict(row._mapping) for row in result.fetchall()]
    return products