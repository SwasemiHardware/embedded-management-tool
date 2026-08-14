from typing import Optional, Any
import json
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


router = APIRouter(prefix="/vendors", tags=["Vendors"])


# --- Schemas ---

class VendorCreate(BaseModel):
    name: str
    website: Optional[str] = None
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None
    notes: Optional[str] = None


class VendorUpdate(BaseModel):
    name: Optional[str] = None
    website: Optional[str] = None
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None
    notes: Optional[str] = None


class ComponentVendorCreate(BaseModel):
    vendor_id: str
    vendor_part_number: Optional[str] = None
    part_link: Optional[str] = None
    unit_price: Optional[float] = None
    currency: Optional[str] = "INR"
    min_order_qty: Optional[int] = 1
    lead_time_days: Optional[int] = None
    notes: Optional[str] = None
    pricing_tiers: Optional[list[dict[str, Any]]] = None
    is_preferred: Optional[bool] = False


class ComponentVendorUpdate(BaseModel):
    vendor_id: Optional[str] = None
    vendor_part_number: Optional[str] = None
    part_link: Optional[str] = None
    unit_price: Optional[float] = None
    currency: Optional[str] = None
    min_order_qty: Optional[int] = None
    lead_time_days: Optional[int] = None
    notes: Optional[str] = None
    pricing_tiers: Optional[list[dict[str, Any]]] = None
    is_preferred: Optional[bool] = None


# --- Vendor CRUD ---

@router.get("/")
async def list_vendors(db: AsyncSession = Depends(get_db)):
    result = await db.execute(text("""
        SELECT v.id, v.name, v.website, v.contact_email, v.contact_phone, v.notes,
               v.created_at, v.updated_at,
               COUNT(cv.id) AS component_count
        FROM vendors v
        LEFT JOIN component_vendors cv ON cv.vendor_id = v.id
        GROUP BY v.id
        ORDER BY v.name ASC
    """))
    return [dict(row._mapping) for row in result.fetchall()]


@router.get("/{vendor_id}")
async def get_vendor(vendor_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("SELECT * FROM vendors WHERE id = CAST(:vid AS UUID)"),
        {"vid": vendor_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Vendor not found")
    return dict(row._mapping)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_vendor(payload: VendorCreate, db: AsyncSession = Depends(get_db)):
    query = text("""
        INSERT INTO vendors (name, website, contact_email, contact_phone, notes)
        VALUES (:name, :website, :contact_email, :contact_phone, :notes)
        RETURNING *
    """)
    try:
        result = await db.execute(query, payload.model_dump())
        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/{vendor_id}")
async def update_vendor(vendor_id: str, payload: VendorUpdate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(
        text("SELECT * FROM vendors WHERE id = CAST(:vid AS UUID)"),
        {"vid": vendor_id}
    )
    row = existing.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Vendor not found")
    data = dict(row._mapping)

    new_vals = payload.model_dump(exclude_none=True)
    for k, v in new_vals.items():
        data[k] = v

    query = text("""
        UPDATE vendors
        SET name=:name, website=:website, contact_email=:contact_email,
            contact_phone=:contact_phone, notes=:notes, updated_at=NOW()
        WHERE id = CAST(:id AS UUID)
        RETURNING *
    """)
    result = await db.execute(query, {
        "id": vendor_id,
        "name": data["name"],
        "website": data.get("website"),
        "contact_email": data.get("contact_email"),
        "contact_phone": data.get("contact_phone"),
        "notes": data.get("notes"),
    })
    await db.commit()
    return dict(result.fetchone()._mapping)


@router.delete("/{vendor_id}")
async def delete_vendor(vendor_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("DELETE FROM vendors WHERE id = CAST(:vid AS UUID) RETURNING id"),
        {"vid": vendor_id}
    )
    if not result.fetchone():
        raise HTTPException(status_code=404, detail="Vendor not found")
    await db.commit()
    return {"message": "Vendor deleted"}


# --- Component Vendor Pricing ---

@router.get("/component/{component_id}")
async def list_component_vendors(component_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT cv.id, cv.component_id, cv.vendor_id, cv.vendor_part_number, cv.part_link,
                   cv.unit_price, cv.currency, cv.min_order_qty, cv.lead_time_days,
                   cv.notes, cv.pricing_tiers, cv.is_preferred, cv.created_at, cv.updated_at,
                   cv.datasheet_url,
                   v.name AS vendor_name, v.website AS vendor_website,
                   v.contact_email AS vendor_email
            FROM component_vendors cv
            JOIN vendors v ON cv.vendor_id = v.id
            WHERE cv.component_id = CAST(:cid AS UUID)
            ORDER BY cv.is_preferred DESC, cv.unit_price ASC NULLS LAST
        """),
        {"cid": component_id}
    )
    return [dict(row._mapping) for row in result.fetchall()]


@router.post("/component/{component_id}", status_code=status.HTTP_201_CREATED)
async def add_component_vendor(component_id: str, payload: ComponentVendorCreate, db: AsyncSession = Depends(get_db)):
    # Verify component exists
    comp = await db.execute(
        text("SELECT id FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": component_id}
    )
    if not comp.fetchone():
        raise HTTPException(status_code=404, detail="Component not found")

    # Verify vendor exists
    vend = await db.execute(
        text("SELECT id FROM vendors WHERE id = CAST(:vid AS UUID)"),
        {"vid": payload.vendor_id}
    )
    if not vend.fetchone():
        raise HTTPException(status_code=404, detail="Vendor not found")

    # If setting as preferred, unset others
    if payload.is_preferred:
        await db.execute(
            text("UPDATE component_vendors SET is_preferred=FALSE WHERE component_id = CAST(:cid AS UUID)"),
            {"cid": component_id}
        )

    query = text("""
        INSERT INTO component_vendors
            (component_id, vendor_id, vendor_part_number, part_link, unit_price, currency,
             min_order_qty, lead_time_days, notes, pricing_tiers, is_preferred)
        VALUES
            (CAST(:component_id AS UUID), CAST(:vendor_id AS UUID), :vendor_part_number, :part_link,
             :unit_price, :currency, :min_order_qty, :lead_time_days, :notes, CAST(:pricing_tiers AS jsonb), :is_preferred)
        RETURNING *
    """)
    try:
        result = await db.execute(query, {
            "component_id": component_id,
            "vendor_id": payload.vendor_id,
            "vendor_part_number": payload.vendor_part_number,
            "part_link": payload.part_link,
            "unit_price": payload.unit_price,
            "currency": payload.currency or "INR",
            "min_order_qty": payload.min_order_qty or 1,
            "lead_time_days": payload.lead_time_days,
            "notes": payload.notes,
            "pricing_tiers": json.dumps(payload.pricing_tiers) if payload.pricing_tiers else None,
            "is_preferred": payload.is_preferred or False,
        })
        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/component-entry/{entry_id}")
async def update_component_vendor(entry_id: str, payload: ComponentVendorUpdate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(
        text("SELECT * FROM component_vendors WHERE id = CAST(:eid AS UUID)"),
        {"eid": entry_id}
    )
    row = existing.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Entry not found")
    data = dict(row._mapping)

    # If setting as preferred, unset others for same component
    if payload.is_preferred:
        await db.execute(
            text("UPDATE component_vendors SET is_preferred=FALSE WHERE component_id = :cid"),
            {"cid": data["component_id"]}
        )

    new_vals = payload.model_dump(exclude_none=True)
    for k, v in new_vals.items():
        data[k] = v

    pricing_tiers_raw = data.get("pricing_tiers")
    if pricing_tiers_raw is not None:
        if isinstance(pricing_tiers_raw, str):
            pricing_tiers_param = pricing_tiers_raw
        else:
            pricing_tiers_param = json.dumps(pricing_tiers_raw) if pricing_tiers_raw else None
    else:
        pricing_tiers_param = None

    query = text("""
        UPDATE component_vendors
        SET vendor_id=CAST(:vendor_id AS UUID), vendor_part_number=:vendor_part_number, part_link=:part_link, unit_price=:unit_price,
            currency=:currency, min_order_qty=:min_order_qty, lead_time_days=:lead_time_days,
            notes=:notes, pricing_tiers=CAST(:pricing_tiers AS jsonb), is_preferred=:is_preferred, updated_at=NOW()
        WHERE id = CAST(:id AS UUID)
        RETURNING *
    """)
    result = await db.execute(query, {
        "id": entry_id,
        "vendor_id": data.get("vendor_id"),
        "vendor_part_number": data.get("vendor_part_number"),
        "part_link": data.get("part_link"),
        "unit_price": data.get("unit_price"),
        "currency": data.get("currency", "INR"),
        "min_order_qty": data.get("min_order_qty", 1),
        "lead_time_days": data.get("lead_time_days"),
        "notes": data.get("notes"),
        "pricing_tiers": pricing_tiers_param,
        "is_preferred": data.get("is_preferred", False),
    })
    await db.commit()
    return dict(result.fetchone()._mapping)


@router.delete("/component-entry/{entry_id}")
async def delete_component_vendor(entry_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("DELETE FROM component_vendors WHERE id = CAST(:eid AS UUID) RETURNING id"),
        {"eid": entry_id}
    )
    if not result.fetchone():
        raise HTTPException(status_code=404, detail="Entry not found")
    await db.commit()
    return {"message": "Vendor pricing entry deleted"}
