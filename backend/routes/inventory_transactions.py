from pydantic import BaseModel
from typing import Optional, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from database.postgres_db import get_db
from Security.current_user import get_current_user
import json
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



# ------------------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------------------
def _get_tiered_price(tiers, qty):
    """Find the best price tier for a given quantity."""
    if not isinstance(tiers, list) or not tiers or not qty:
        return None
    best = None
    for t in tiers:
        from_qty = t.get("from")
        to_qty = t.get("to")
        price = t.get("price")
        if from_qty is None or price is None:
            continue
        try:
            from_qty = float(from_qty)
            price = float(price)
        except (TypeError, ValueError):
            continue
        if to_qty is not None:
            try:
                to_qty = float(to_qty)
            except (TypeError, ValueError):
                to_qty = None
        if from_qty <= qty and (to_qty is None or qty <= to_qty):
            if best is None or from_qty >= best["from"]:
                best = {"from": from_qty, "price": price}
    return best["price"] if best else None


# ------------------------------------------------------------------------------
# Schemas
# ------------------------------------------------------------------------------
class TransactionCreate(BaseModel):
    component_id: str
    quantity_change: int
    note: Optional[str] = None
    person_name: Optional[str] = None
    vendor_id: Optional[str] = None
    unit_price: Optional[float] = None


# ------------------------------------------------------------------------------
# Router
# ------------------------------------------------------------------------------
router = APIRouter(prefix="/inventory-transactions", tags=["Inventory Transactions"])


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_transaction(
    payload: TransactionCreate,
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
):
    component = await db.execute(
        text("SELECT id, attributes FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": payload.component_id}
    )
    comp_row = component.fetchone()
    if not comp_row:
        raise HTTPException(status_code=404, detail="Component not found")

    current_qty = int(comp_row._mapping["attributes"].get("Available Qty", 0))
    new_qty = max(0, current_qty + payload.quantity_change)
    txn_type = "IN" if payload.quantity_change > 0 else "OUT" if payload.quantity_change < 0 else "ADJUST"
    user_id = str(current_user["id"])

    unit_price = payload.unit_price
    # Auto-calculate tier price for stock IN with a vendor
    if unit_price is None and payload.quantity_change > 0 and payload.vendor_id:
        try:
            cv_res = await db.execute(
                text("""
                    SELECT pricing_tiers FROM component_vendors
                    WHERE component_id = CAST(:cid AS UUID) AND vendor_id = CAST(:vid AS UUID)
                    LIMIT 1
                """),
                {"cid": payload.component_id, "vid": payload.vendor_id},
            )
            cv_row = cv_res.fetchone()
            if cv_row:
                raw_tiers = cv_row._mapping.get("pricing_tiers")
                if isinstance(raw_tiers, str):
                    raw_tiers = json.loads(raw_tiers)
                tier_price = _get_tiered_price(raw_tiers, payload.quantity_change)
                if tier_price is not None:
                    unit_price = tier_price
        except Exception:
            pass

    vendor_value = f"CAST(:vendor_id AS UUID)" if payload.vendor_id else "NULL"
    price_value = ":unit_price" if unit_price is not None else "NULL"

    query = text(f"""
         INSERT INTO inventory_transactions
            (component_id, user_id, type, quantity_change, resulting_quantity, note, person_name, vendor_id, unit_price)
        VALUES
            (CAST(:component_id AS UUID), CAST(:user_id AS UUID),
             CAST(:type AS transaction_type), :quantity_change, :resulting_quantity, :note, :person_name,
             {vendor_value}, {price_value})
        RETURNING id, component_id, user_id, type, quantity_change,
                  resulting_quantity, note, person_name, vendor_id, unit_price, created_at;
    """)

    update_comp = text("""
        UPDATE components
        SET attributes = jsonb_set(attributes, '{Available Qty}', CAST(:new_qty AS jsonb)),
            updated_at = NOW()
        WHERE id = CAST(:cid AS UUID)
    """)

    params = {
        "component_id":      payload.component_id,
        "user_id":           user_id,
        "type":              txn_type,
        "quantity_change":   payload.quantity_change,
        "resulting_quantity": new_qty,
        "note":              payload.note,
        "person_name":       payload.person_name,
    }
    if payload.vendor_id:
        params["vendor_id"] = payload.vendor_id
    if unit_price is not None:
        params["unit_price"] = unit_price

    try:
        result = await db.execute(query, params)

        await db.execute(update_comp, {
            "cid":      payload.component_id,
            "new_qty":  json.dumps(new_qty),
        })

        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/")
async def list_all_transactions(db: AsyncSession = Depends(get_db)):
    """Global transaction log — useful for audit/dashboard views."""
    result = await db.execute(text("""
        SELECT it.id, it.component_id, it.user_id, it.type,
               it.quantity_change, it.resulting_quantity, it.note, it.person_name,
               it.vendor_id, it.unit_price, it.created_at,
               c.display_code, t.name AS type_name,
               v.name AS vendor_name
        FROM inventory_transactions it
        JOIN components c  ON it.component_id = c.id
        JOIN component_types t ON c.type_id = t.id
        LEFT JOIN vendors v ON it.vendor_id = v.id
        ORDER BY it.created_at DESC
    """))
    return [dict(row._mapping) for row in result.fetchall()]


@router.get("/{component_id}")
async def get_component_transactions(component_id: str, db: AsyncSession = Depends(get_db)):
    """Full transaction history for a specific component."""
    result = await db.execute(
        text("""
            SELECT it.id, it.component_id, it.user_id, it.type,
                   it.quantity_change, it.resulting_quantity, it.note, it.person_name,
                   it.vendor_id, it.unit_price, it.created_at,
                   v.name AS vendor_name
            FROM inventory_transactions it
            LEFT JOIN vendors v ON it.vendor_id = v.id
            WHERE it.component_id = CAST(:cid AS UUID)
            ORDER BY it.created_at DESC
        """),
        {"cid": component_id}
    )
    return [dict(row._mapping) for row in result.fetchall()]
