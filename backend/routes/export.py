import csv
import io
import json
import uuid
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from database.postgres_db import get_db
from io import BytesIO
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



router = APIRouter(prefix="/export", tags=["Export"])

HEADER_FILL = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
HEADER_FONT = Font(name="Calibri", bold=True, color="FFFFFF", size=11)
HEADER_FONT_MONO = Font(name="Consolas", bold=True, color="FFFFFF", size=11)
CELL_FONT = Font(name="Calibri", size=11)
CELL_FONT_MONO = Font(name="Consolas", size=11)
ACCENT_FILL = PatternFill(start_color="2563EB", end_color="2563EB", fill_type="solid")
THIN_BORDER = Border(
    left=Side(style="thin", color="E2E8F0"),
    right=Side(style="thin", color="E2E8F0"),
    top=Side(style="thin", color="E2E8F0"),
    bottom=Side(style="thin", color="E2E8F0"),
)
STRIPE_FILL = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")
ACCENT_STRIPE_FILL = PatternFill(start_color="EFF6FF", end_color="EFF6FF", fill_type="solid")

# Inventory export layout (matches SWASEMI BOM spreadsheet)
INVENTORY_COLUMNS = [
    "S.No", "SS.No", "Part /Value Number", "Package", "Designator",
    "Quantity", "Vendor", "Code", "Unit Price", "Total Unit Price", "Remark",
]
NUM_INV_COLS = len(INVENTORY_COLUMNS)

_BLACK_THIN = Side(style="hair", color="000000")
_BLACK_MEDIUM = Side(style="medium", color="000000")
_MEDIUM_BORDER = Border(
    left=_BLACK_MEDIUM, right=_BLACK_MEDIUM, top=_BLACK_MEDIUM, bottom=_BLACK_MEDIUM,
)
_INV_CELL_BORDER = Border(
    left=_BLACK_MEDIUM, right=_BLACK_MEDIUM, top=_BLACK_MEDIUM, bottom=_BLACK_MEDIUM,
)
_INV_SECTION_BORDER = Border(
    left=_BLACK_MEDIUM, right=_BLACK_MEDIUM, top=_BLACK_MEDIUM, bottom=_BLACK_MEDIUM,
)
_INV_SECTION_FILL = PatternFill(start_color="D9D9D9", end_color="D9D9D9", fill_type="solid")
_INV_TITLE_FONT = Font(name="Calibri", bold=True, size=14)
_INV_SUBTITLE_FONT = Font(name="Calibri", bold=True, size=12)
_INV_SECTION_FONT = Font(name="Calibri", bold=True, size=11)
_INV_HEADER_FONT = Font(name="Calibri", bold=True, size=10)
_INV_DATA_FONT = Font(name="Calibri", size=10)
_INV_TOTAL_FONT = Font(name="Calibri", bold=True, size=10)
_INV_COL_WIDTHS = [6, 6, 22, 14, 24, 10, 14, 14, 14, 16, 14]

_REF_COL_WIDTHS = [7.14, 8.57, 31.0, 24.57, 48.57, 12.0, 11.71, 20.43, 22.0, 29.71, 17.86]
_NUM_COLS = 11

_REF_TITLE_FONT = Font(name="Calibri", bold=True, size=16)
_REF_HEADER_FONT = Font(name="Calibri", bold=True, size=16)
_REF_SECTION_FONT = Font(name="Calibri", bold=True, size=16)
_REF_DATA_FONT = Font(name="Calibri", size=11)
_REF_DNM_FONT = Font(name="Calibri", bold=True, size=14)
_REF_TOTAL_FONT = Font(name="Calibri", bold=True, size=16)

_HAIR = Side(style="hair", color="000000")
_MED = Side(style="medium", color="000000")

def _style_header(ws, num_cols: int, header_row: int = 2):
    for col in range(1, num_cols + 1):
        cell = ws.cell(row=header_row, column=col)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT_MONO if col == 1 else HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = THIN_BORDER


def _style_data(ws, num_rows: int, num_cols: int, header_row: int = 2):
    for row in range(header_row + 1, num_rows + 1):
        is_even = row % 2 == 0
        for col in range(1, num_cols + 1):
            cell = ws.cell(row=row, column=col)
            cell.font = CELL_FONT_MONO if col == 1 else CELL_FONT
            cell.alignment = Alignment(horizontal="center", vertical="center")
            cell.border = THIN_BORDER
            if is_even:
                stripe = ACCENT_STRIPE_FILL if col == 1 else STRIPE_FILL
                ws.cell(row=row, column=col).fill = stripe


def _format_rupee(amount) -> str:
    if amount is None:
        return ""
    try:
        return f"₹ {float(amount):.2f}"
    except (TypeError, ValueError):
        return ""


BOM_COLUMNS = [
    "S.No", "SS.No", "Part /Value Number", "Package", "Designator",
    "Quantity", "Vendor", "Code", "Unit Price", "Total Unit Price", "Remark",
]
NUM_BOM_COLS = len(BOM_COLUMNS)

PROD_RUN_COLUMNS = [
    "S.No", "SS.No", "Part /Value Number", "Package", "Designator",
    "Quantity", "Vendor", "Code", "Unit Price", "Tier Price", "Total Unit Price", "Remark",
]
NUM_PROD_RUN_COLS = len(PROD_RUN_COLUMNS)
PROD_RUN_COL_WIDTHS = [7.14, 8.57, 31.0, 24.57, 48.57, 12.0, 11.71, 20.43, 22.0, 14.0, 29.71, 17.86]


def _parse_bom_item(item: dict) -> dict:
    attrs = item.get("component_attributes") or {}
    is_dnm = item.get("is_dnm", False) or _is_do_not_mount(attrs)
    qty_req = item.get("quantity_required") or 0
    try:
        qty_req = int(qty_req)
    except (TypeError, ValueError):
        qty_req = 0

    unit_price = item.get("preferred_unit_price")
    try:
        unit_price = float(unit_price) if unit_price is not None else None
    except (TypeError, ValueError):
        unit_price = None

    # Apply tier pricing for the required quantity
    tiers = item.get("vendor_pricing_tiers") or item.get("pricing_tiers")
    if isinstance(tiers, str):
        try:
            tiers = json.loads(tiers)
        except Exception:
            tiers = None
    tier_price = _get_tiered_price(tiers, qty_req)
    effective_unit_price = tier_price if tier_price is not None else unit_price

    total_price = (qty_req * effective_unit_price) if effective_unit_price is not None else None
    status = "SHORTAGE" if (item.get("quantity_in_stock") or 0) < qty_req else "OK"

    remark_parts = []
    if is_dnm:
        remark_parts.append("DO NOT MOUNT")
    elif status == "SHORTAGE":
        remark_parts.append("SHORTAGE")
    if tier_price is not None and tier_price != unit_price:
        remark_parts.append(f"Tier {_format_rupee(tier_price)}")
    ds_url = item.get("datasheet_url")
    if ds_url:
        remark_parts.append(f"Datasheet: {ds_url}")

    return {
        "part_value": "DNM ITEM" if is_dnm else (attrs.get("Identifier / Name") or attrs.get("Part / Value") or item.get("display_code") or ""),
        "package": attrs.get("Package") or "",
        "designator": item.get("reference_designators") or "",
        "quantity": qty_req,
        "vendor": item.get("preferred_vendor_name") or "",
        "code": item.get("vendor_part_number") or item.get("display_code") or "",
        "unit_price": effective_unit_price,
        "base_unit_price": unit_price,
        "tier_price": tier_price,
        "total_price": total_price,
        "remark": "; ".join(remark_parts),
        "type_name": (item.get("component_type_name") or "OTHER").upper(),
        "display_code": item.get("display_code") or "",
        "is_dnm": is_dnm,
    }


def _build_bom_sections(items: list) -> list:
    groups = defaultdict(list)

    for item in items:
        parsed = _parse_bom_item(item)
        groups[parsed["type_name"]].append(parsed)

    sections = []
    global_sno = 0
    section_total = 0.0

    for type_name in sorted(groups.keys()):
        all_items = groups[type_name]
        section = {"type_name": type_name, "rows": [], "section_total": 0.0}

        for ss_no, item in enumerate(all_items, start=1):
            global_sno += 1
            section["rows"].append({"sno": global_sno, "ss_no": ss_no, **item})
            if not item["is_dnm"] and item["total_price"] is not None:
                section["section_total"] += item["total_price"]

        sections.append(section)
    return sections


def _bom_row_values(entry: dict, include_sno: bool = True) -> list:
    return [
        entry.get("sno", "") if include_sno else "",
        entry.get("ss_no", ""),
        entry.get("part_value", ""),
        entry.get("package", ""),
        entry.get("designator", ""),
        entry.get("quantity", ""),
        entry.get("vendor", ""),
        entry.get("code", ""),
        _format_rupee(entry.get("unit_price")),
        _format_rupee(entry.get("total_price")),
        entry.get("remark", ""),
    ]


def _get_tiered_price(tiers, qty):
    """Find the best price tier for a given quantity (matches frontend logic)."""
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


def _parse_attrs(raw) -> dict:
    attrs = raw or {}
    if isinstance(attrs, str):
        attrs = json.loads(attrs)
    return attrs


async def _fetch_inventory_rows(db: AsyncSession) -> list:
    result = await db.execute(text("""
        SELECT c.id, c.display_code, c.type_id, c.attributes, c.created_at, c.updated_at,
               t.name AS type_name,
               v.name AS preferred_vendor_name,
               cv.unit_price AS preferred_unit_price,
               cv.currency AS preferred_currency,
               cv.vendor_part_number
        FROM components c
        JOIN component_types t ON c.type_id = t.id
        LEFT JOIN component_vendors cv ON cv.component_id = c.id AND cv.is_preferred = TRUE
        LEFT JOIN vendors v ON v.id = cv.vendor_id
        ORDER BY t.name ASC, c.display_code ASC
    """))
    return [dict(r._mapping) for r in result.fetchall()]


def _is_do_not_mount(attrs: dict) -> bool:
    remark = str(attrs.get("Remark") or attrs.get("remark") or "")
    mount_status = str(attrs.get("Mount Status") or attrs.get("mount_status") or "")
    return "DO NOT MOUNT" in remark.upper() or mount_status.upper() == "DO NOT MOUNT"


def _parse_inventory_item(row: dict) -> dict:
    attrs = _parse_attrs(row.get("attributes"))
    remark = str(attrs.get("Remark") or attrs.get("remark") or "")
    is_dnm = _is_do_not_mount(attrs)

    qty_raw = attrs.get("Available Qty", 0)
    try:
        qty = int(qty_raw)
    except (TypeError, ValueError):
        qty = 0

    unit_price = row.get("preferred_unit_price")
    try:
        unit_price = float(unit_price) if unit_price is not None else None
    except (TypeError, ValueError):
        unit_price = None

    total_price = (qty * unit_price) if unit_price is not None else None

    return {
        "part_value": attrs.get("Identifier / Name") or attrs.get("Part / Value") or "",
        "package": attrs.get("Package") or "",
        "designator": attrs.get("Designator") or attrs.get("Designators") or "",
        "quantity": qty,
        "vendor": row.get("preferred_vendor_name") or "",
        "code": row.get("vendor_part_number") or row.get("display_code") or "",
        "unit_price": unit_price,
        "total_price": total_price,
        "remark": "" if is_dnm else remark,
        "is_dnm": is_dnm,
        "type_name": (row.get("type_name") or "OTHER").upper(),
    }


def _build_inventory_sections(rows: list) -> list:
    groups: dict[str, dict] = defaultdict(lambda: {"mount": [], "dnm": []})
    for row in rows:
        item = _parse_inventory_item(row)
        bucket = "dnm" if item["is_dnm"] else "mount"
        groups[item["type_name"]][bucket].append(item)

    sections = []
    global_sno = 0

    for type_name in sorted(groups.keys()):
        mount_items = groups[type_name]["mount"]
        dnm_items = groups[type_name]["dnm"]
        if not mount_items and not dnm_items:
            continue

        section = {
            "type_name": type_name,
            "rows": [],
            "dnm_rows": [],
            "section_total": 0.0,
        }

        for ss_no, item in enumerate(mount_items, start=1):
            global_sno += 1
            section["rows"].append({
                "sno": global_sno,
                "ss_no": ss_no,
                **item,
            })
            if item["total_price"] is not None:
                section["section_total"] += item["total_price"]

        dnm_ss = 0
        for item in dnm_items:
            dnm_ss += 1
            section["dnm_rows"].append({
                "ss_no": dnm_ss,
                **item,
            })

        sections.append(section)

    return sections


def _inventory_row_values(entry: dict, include_sno: bool = True) -> list:
    return [
        entry.get("sno", "") if include_sno else "",
        entry.get("ss_no", ""),
        entry.get("part_value", ""),
        entry.get("package", ""),
        entry.get("designator", ""),
        entry.get("quantity", ""),
        entry.get("vendor", ""),
        entry.get("code", ""),
        _format_rupee(entry.get("unit_price")),
        _format_rupee(entry.get("total_price")),
        entry.get("remark", ""),
    ]


def _style_inv_row(ws, row_idx: int, font=None, fill=None, border=None, align_center=True):
    for col in range(1, NUM_INV_COLS + 1):
        cell = ws.cell(row=row_idx, column=col)
        cell.font = font or _INV_DATA_FONT
        if fill:
            cell.fill = fill
        cell.border = border or _INV_CELL_BORDER
        cell.alignment = Alignment(
            horizontal="center" if align_center else "left",
            vertical="center",
            wrap_text=True,
        )


def _style_sheet_frame(ws, start_row: int, end_row: int, start_col: int = 1, end_col: int = None):
    end_col = end_col or ws.max_column
    for r in range(start_row, end_row + 1):
        for c in range(start_col, end_col + 1):
            cell = ws.cell(row=r, column=c)
            if cell.border == Border():
                cell.border = _INV_CELL_BORDER
            else:
                cell.border = _INV_CELL_BORDER


def _write_inventory_xlsx(sections: list) -> BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = "Inventory"

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=NUM_INV_COLS)
    title = ws.cell(row=1, column=1, value="SWASEMI")
    title.font = _INV_TITLE_FONT
    title.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 24

    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=NUM_INV_COLS)
    subtitle = ws.cell(row=2, column=1, value="FULL INVENTORY")
    subtitle.font = _INV_SUBTITLE_FONT
    subtitle.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[2].height = 20

    header_row = 3
    _style_sheet_frame(ws, 1, 2, 1, NUM_INV_COLS)
    for col_idx, header in enumerate(INVENTORY_COLUMNS, start=1):
        cell = ws.cell(row=header_row, column=col_idx, value=header)
        cell.font = _INV_HEADER_FONT
        cell.border = _INV_CELL_BORDER
        cell.alignment = Alignment(horizontal="center", vertical="center")

    current_row = header_row + 1

    for section in sections:
        ws.merge_cells(
            start_row=current_row, start_column=1,
            end_row=current_row, end_column=NUM_INV_COLS,
        )
        sec_cell = ws.cell(row=current_row, column=1, value=section["type_name"])
        sec_cell.font = _INV_SECTION_FONT
        sec_cell.fill = _INV_SECTION_FILL
        sec_cell.border = _INV_SECTION_BORDER
        sec_cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[current_row].height = 18
        current_row += 1

        for entry in section["rows"]:
            for col_idx, val in enumerate(_inventory_row_values(entry), start=1):
                ws.cell(row=current_row, column=col_idx, value=val)
            _style_inv_row(ws, current_row)
            current_row += 1

        if section["dnm_rows"]:
            dnm_designators = ", ".join(
                r["designator"] for r in section["dnm_rows"] if r.get("designator")
            )
            dnm_qty = sum(r.get("quantity", 0) for r in section["dnm_rows"])
            ws.cell(row=current_row, column=3, value="DO NOT MOUNT")
            ws.cell(row=current_row, column=5, value=dnm_designators)
            ws.cell(row=current_row, column=6, value=dnm_qty if dnm_qty else "")
            _style_inv_row(ws, current_row, font=_INV_SECTION_FONT)
            current_row += 1

            for entry in section["dnm_rows"]:
                values = _inventory_row_values(entry, include_sno=False)
                for col_idx, val in enumerate(values, start=1):
                    ws.cell(row=current_row, column=col_idx, value=val)
                _style_inv_row(ws, current_row)
                current_row += 1

        ws.cell(row=current_row, column=3, value="Total")
        ws.cell(row=current_row, column=10, value=_format_rupee(section["section_total"]))
        _style_inv_row(ws, current_row, font=_INV_TOTAL_FONT, border=_INV_SECTION_BORDER)
        current_row += 1

    _style_sheet_frame(ws, header_row, current_row - 1, 1, NUM_INV_COLS)

    for i, width in enumerate(_INV_COL_WIDTHS, start=1):
        ws.column_dimensions[get_column_letter(i)].width = width

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _write_inventory_csv(sections: list) -> bytes:
    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["SWASEMI"])
    writer.writerow(["FULL INVENTORY"])
    writer.writerow([])
    writer.writerow(INVENTORY_COLUMNS)

    for section in sections:
        writer.writerow([section["type_name"]] + [""] * (NUM_INV_COLS - 1))

        for entry in section["rows"]:
            writer.writerow(_inventory_row_values(entry))

        if section["dnm_rows"]:
            dnm_designators = ", ".join(
                r["designator"] for r in section["dnm_rows"] if r.get("designator")
            )
            dnm_qty = sum(r.get("quantity", 0) for r in section["dnm_rows"])
            writer.writerow(["", "", "DO NOT MOUNT", "", dnm_designators, dnm_qty if dnm_qty else "", "", "", "", "", ""])
            for entry in section["dnm_rows"]:
                writer.writerow(_inventory_row_values(entry, include_sno=False))

        writer.writerow(["", "", "Total", "", "", "", "", "", "", _format_rupee(section["section_total"]), ""])
        writer.writerow([])

    return output.getvalue().encode("utf-8-sig")


@router.get("/inventory/xlsx")
async def export_inventory_xlsx(db: AsyncSession = Depends(get_db)):
    rows = await _fetch_inventory_rows(db)
    sections = _build_inventory_sections(rows)
    buf = _write_inventory_xlsx(sections)

    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=inventory_export.xlsx"},
    )


@router.get("/inventory/csv")
async def export_inventory_csv(db: AsyncSession = Depends(get_db)):
    rows = await _fetch_inventory_rows(db)
    sections = _build_inventory_sections(rows)
    csv_bytes = _write_inventory_csv(sections)

    return StreamingResponse(
        iter([csv_bytes]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=inventory_export.csv"},
    )


# ─────────────────────────────────────────────────────────────────────────────
# BOM EXPORT  (CSV + XLSX, grouped by component type)
# ─────────────────────────────────────────────────────────────────────────────

def _validate_bom_id(bom_id: str) -> None:
    try:
        uuid.UUID(bom_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="BOM not found")


async def _fetch_bom_data(bom_id: str, db: AsyncSession):
    """Return (bom_meta, items_list) where items include preferred vendor info."""
    _validate_bom_id(bom_id)
    bom_res = await db.execute(
        text("""
            SELECT b.id, b.name, b.version, b.created_at,
                   p.name AS product_name
            FROM boms b
            LEFT JOIN products p ON b.product_id = p.id
            WHERE b.id = CAST(:bid AS UUID)
        """),
        {"bid": bom_id},
    )
    bom_row = bom_res.fetchone()
    if not bom_row:
        return None, []
    bom_meta = dict(bom_row._mapping)

    items_res = await db.execute(
        text("""
            SELECT
                bi.id,
                bi.quantity_required,
                bi.reference_designators,
                bi.is_dnm,
                COALESCE(bi.component_type_name, t.name) AS component_type_name,
                c.display_code,
                c.attributes AS component_attributes,
                COALESCE(NULLIF(TRIM(c.attributes->>'Available Qty'), '')::integer, 0) AS quantity_in_stock,
                v.name       AS preferred_vendor_name,
                cv.unit_price    AS preferred_unit_price,
                cv.currency      AS preferred_currency,
                cv.vendor_part_number AS vendor_part_number,
                cv.lead_time_days,
                cv.datasheet_url,
                cv.notes AS vendor_notes,
                cv.pricing_tiers AS vendor_pricing_tiers
            FROM bom_items bi
            LEFT JOIN components c   ON bi.component_id = c.id
            LEFT JOIN component_types t ON c.type_id = t.id
            LEFT JOIN component_vendors cv ON cv.component_id = c.id AND cv.is_preferred = TRUE
            LEFT JOIN vendors v ON v.id = cv.vendor_id
            WHERE bi.bom_id = CAST(:bid AS UUID)
            ORDER BY COALESCE(bi.component_type_name, t.name) ASC, c.display_code ASC
        """),
        {"bid": bom_id},
    )
    items = []
    for row in items_res.fetchall():
        d = dict(row._mapping)
        attrs = d.get("component_attributes") or {}
        if isinstance(attrs, str):
            attrs = json.loads(attrs)
        d["component_attributes"] = attrs
        items.append(d)
    return bom_meta, items


@router.get("/bom/{bom_id}/csv")
async def export_bom_csv(bom_id: str, db: AsyncSession = Depends(get_db)):
    from fastapi import HTTPException as _HTTPException

    bom_meta, items = await _fetch_bom_data(bom_id, db)
    if bom_meta is None:
        raise _HTTPException(status_code=404, detail="BOM not found")

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["SWASEMI"])
    writer.writerow(["BILL OF MATERIALS"])
    writer.writerow(["BOM Name", bom_meta["name"]])
    writer.writerow(["Product", bom_meta.get("product_name") or "—"])
    writer.writerow(["Version", bom_meta.get("version") or "1.0"])
    writer.writerow([])

    sections = _build_bom_sections(items)
    for section in sections:
        writer.writerow([section["type_name"]])
        writer.writerow(BOM_COLUMNS)
        for entry in section["rows"]:
            writer.writerow(_bom_row_values(entry))

        writer.writerow(["", "", "Total", "", "", "", "", "", "", _format_rupee(section["section_total"]), ""])
        writer.writerow([])

    csv_bytes = output.getvalue().encode("utf-8-sig")
    safe_name = bom_meta["name"].replace(" ", "_").replace("/", "-")

    return StreamingResponse(
        iter([csv_bytes]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=BOM_{safe_name}_v{bom_meta.get('version','1')}.csv"},
    )


def _ref_set_cell(ws, row, col, value, font=None, border=None, alignment=None, fill=None):
    cell = ws.cell(row=row, column=col, value=value)
    cell.font = font or _REF_DATA_FONT
    cell.border = border or _INV_CELL_BORDER
    cell.alignment = alignment or Alignment(horizontal="center", vertical="center", wrap_text=False)
    if fill:
        cell.fill = fill

def _ref_data_borders(col_idx=None, is_first=None, is_last=None):
    return _INV_CELL_BORDER


@router.get("/bom/{bom_id}/xlsx")
async def export_bom_xlsx(bom_id: str, db: AsyncSession = Depends(get_db)):
    from fastapi import HTTPException as _HTTPException

    bom_meta, items = await _fetch_bom_data(bom_id, db)
    if bom_meta is None:
        raise _HTTPException(status_code=404, detail="BOM not found")

    wb = Workbook()
    ws = wb.active
    ws.title = "BOM"

    ALIGN_CENTER = Alignment(horizontal="center", vertical="center")

    for i, w in enumerate(_REF_COL_WIDTHS, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    ws.row_dimensions[1].height = 21.75
    ws.row_dimensions[2].height = 21.75
    ws.row_dimensions[3].height = 21.75

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=_NUM_COLS)
    _ref_set_cell(ws, 1, 1, "SWASEMI", font=_REF_TITLE_FONT, alignment=ALIGN_CENTER)

    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=_NUM_COLS)
    _ref_set_cell(ws, 2, 1, bom_meta["name"], font=_REF_TITLE_FONT, alignment=ALIGN_CENTER)

    for col_idx, header in enumerate(BOM_COLUMNS, start=1):
        _ref_set_cell(ws, 3, col_idx, header, font=_REF_HEADER_FONT, alignment=ALIGN_CENTER)

    current_row = 4
    sections = _build_bom_sections(items)
    grand_total = 0.0

    for section in sections:
        ws.merge_cells(start_row=current_row, start_column=1, end_row=current_row, end_column=_NUM_COLS)
        _ref_set_cell(ws, current_row, 1, section["type_name"],
                       font=_REF_SECTION_FONT, alignment=ALIGN_CENTER)
        ws.row_dimensions[current_row].height = 21.75
        current_row += 1

        rows = section["rows"]
        for i, entry in enumerate(rows):
            is_first = (i == 0)
            is_last = (i == len(rows) - 1)
            raw_vals = _bom_row_values(entry)
            for col_idx, val in enumerate(raw_vals, start=1):
                border = _ref_data_borders(col_idx, is_first, is_last)
                _ref_set_cell(ws, current_row, col_idx, val,
                               font=_REF_DATA_FONT, border=border, alignment=ALIGN_CENTER)
            ws.row_dimensions[current_row].height = 15.75 if i > 0 else 21.75
            current_row += 1

        sec_total = section["section_total"]
        grand_total += sec_total

        ws.cell(row=current_row, column=9).value = "Total"
        ws.cell(row=current_row, column=10).value = sec_total
        for col_idx in range(1, _NUM_COLS + 1):
            _ref_set_cell(ws, current_row, col_idx, ws.cell(row=current_row, column=col_idx).value or "",
                           font=_REF_TOTAL_FONT, alignment=ALIGN_CENTER)
        ws.row_dimensions[current_row].height = 21.75
        current_row += 1

    ws.cell(row=current_row, column=9).value = "Total Per Unit"
    ws.cell(row=current_row, column=10).value = grand_total
    for col_idx in range(1, _NUM_COLS + 1):
        _ref_set_cell(ws, current_row, col_idx, ws.cell(row=current_row, column=col_idx).value or "",
                       font=_REF_TOTAL_FONT, alignment=ALIGN_CENTER)
    ws.row_dimensions[current_row].height = 21.75

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)

    safe_name = bom_meta["name"].replace(" ", "_").replace("/", "-")
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=BOM_{safe_name}_v{bom_meta.get('version','1')}.xlsx"},
    )


# ─────────────────────────────────────────────────────────────────────────────
# PRODUCTION RUN EXPORT  (multi-BOM per product, quantity multiplier)
# ─────────────────────────────────────────────────────────────────────────────

def _merge_bom_items(all_items: list[dict]) -> list[dict]:
    """Merge BOM items from multiple BOMs by component_id, summing quantities and merging designators."""
    merged = {}
    for item in all_items:
        cid = item.get("component_id") or str(uuid.uuid4())
        if cid in merged:
            existing = merged[cid]
            existing["quantity_required"] = (existing.get("quantity_required") or 0) + (item.get("quantity_required") or 0)
            des_a = (existing.get("reference_designators") or "").strip()
            des_b = (item.get("reference_designators") or "").strip()
            if des_a and des_b:
                existing["reference_designators"] = f"{des_a}, {des_b}"
            elif des_b:
                existing["reference_designators"] = des_b
        else:
            merged[cid] = dict(item)
    return list(merged.values())


@router.get("/product/{product_id}/production-run")
async def export_production_run(
    product_id: str,
    quantity: int = 1,
    db: AsyncSession = Depends(get_db),
):
    from fastapi import HTTPException as _HTTPException

    try:
        uuid.UUID(product_id)
    except ValueError:
        raise _HTTPException(status_code=404, detail="Product not found")

    if quantity < 1:
        raise _HTTPException(status_code=400, detail="Quantity must be at least 1")

    prod_res = await db.execute(
        text("SELECT id, name, attributes FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id},
    )
    prod_row = prod_res.fetchone()
    if not prod_row:
        raise _HTTPException(status_code=404, detail="Product not found")

    prod = dict(prod_row._mapping)
    raw_attrs = prod.get("attributes") or {}
    if isinstance(raw_attrs, str):
        raw_attrs = json.loads(raw_attrs)
    bom_refs = raw_attrs.get("bom_refs") or []
    if not bom_refs:
        raise _HTTPException(status_code=400, detail="Product has no linked BOMs")

    all_items = []
    for bid in bom_refs:
        try:
            uuid.UUID(bid)
        except ValueError:
            continue
        items_res = await db.execute(
            text("""
                SELECT
                bi.id,
                bi.component_id,
                bi.quantity_required,
                bi.reference_designators,
                bi.is_dnm,
                COALESCE(bi.component_type_name, t.name) AS component_type_name,
                c.display_code,
                    c.attributes AS component_attributes,
                    COALESCE(NULLIF(TRIM(c.attributes->>'Available Qty'), '')::integer, 0) AS quantity_in_stock,
                    v.name       AS preferred_vendor_name,
                    cv.unit_price    AS preferred_unit_price,
                    cv.currency      AS preferred_currency,
                    cv.vendor_part_number AS vendor_part_number,
                    cv.lead_time_days,
                    cv.datasheet_url,
                    cv.notes AS vendor_notes,
                    cv.pricing_tiers AS vendor_pricing_tiers
                FROM bom_items bi
                LEFT JOIN components c   ON bi.component_id = c.id
                LEFT JOIN component_types t ON c.type_id = t.id
                LEFT JOIN component_vendors cv ON cv.component_id = c.id AND cv.is_preferred = TRUE
                LEFT JOIN vendors v ON v.id = cv.vendor_id
                WHERE bi.bom_id = CAST(:bid AS UUID)
                ORDER BY COALESCE(bi.component_type_name, t.name) ASC, c.display_code ASC
            """),
            {"bid": bid},
        )
        for row in items_res.fetchall():
            d = dict(row._mapping)
            attrs = d.get("component_attributes") or {}
            if isinstance(attrs, str):
                attrs = json.loads(attrs)
            d["component_attributes"] = attrs
            all_items.append(d)

    if not all_items:
        raise _HTTPException(status_code=400, detail="No items found in linked BOMs")

    # Merge items from multiple BOMs, then multiply quantities
    merged_items = _merge_bom_items(all_items)
    for item in merged_items:
        item["quantity_required"] = (item.get("quantity_required") or 0) * quantity

    sections = _build_bom_sections(merged_items)

    wb = Workbook()
    ws = wb.active
    ws.title = "Production Run"

    ALIGN_CENTER = Alignment(horizontal="center", vertical="center")

    for i, w in enumerate(PROD_RUN_COL_WIDTHS, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    ws.row_dimensions[1].height = 21.75
    ws.row_dimensions[2].height = 21.75
    ws.row_dimensions[3].height = 21.75

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=NUM_PROD_RUN_COLS)
    _ref_set_cell(ws, 1, 1, "SWASEMI", font=_REF_TITLE_FONT, alignment=ALIGN_CENTER)

    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=NUM_PROD_RUN_COLS)
    _ref_set_cell(ws, 2, 1, f"{prod['name']} — Run of {quantity}", font=_REF_TITLE_FONT, alignment=ALIGN_CENTER)

    for col_idx, header in enumerate(PROD_RUN_COLUMNS, start=1):
        _ref_set_cell(ws, 3, col_idx, header, font=_REF_HEADER_FONT, alignment=ALIGN_CENTER)

    current_row = 4
    grand_total = 0.0

    for section in sections:
        ws.merge_cells(start_row=current_row, start_column=1, end_row=current_row, end_column=NUM_PROD_RUN_COLS)
        _ref_set_cell(ws, current_row, 1, section["type_name"],
                       font=_REF_SECTION_FONT, alignment=ALIGN_CENTER)
        ws.row_dimensions[current_row].height = 21.75
        current_row += 1

        rows = section["rows"]
        for i, entry in enumerate(rows):
            is_first = (i == 0)
            is_last = (i == len(rows) - 1)
            raw_vals = [
                entry.get("sno", ""),
                entry.get("ss_no", ""),
                entry.get("part_value", ""),
                entry.get("package", ""),
                entry.get("designator", ""),
                entry.get("quantity", ""),
                entry.get("vendor", ""),
                entry.get("code", ""),
                _format_rupee(entry.get("base_unit_price")),
                _format_rupee(entry.get("tier_price")),
                _format_rupee(entry.get("total_price")),
                entry.get("remark", ""),
            ]
            for col_idx, val in enumerate(raw_vals, start=1):
                border = _ref_data_borders(col_idx, is_first, is_last)
                _ref_set_cell(ws, current_row, col_idx, val,
                               font=_REF_DATA_FONT, border=border, alignment=ALIGN_CENTER)
            ws.row_dimensions[current_row].height = 15.75 if i > 0 else 21.75
            current_row += 1

        sec_total = section["section_total"]
        grand_total += sec_total

        ws.cell(row=current_row, column=10).value = "Total"
        ws.cell(row=current_row, column=11).value = sec_total
        for col_idx in range(1, NUM_PROD_RUN_COLS + 1):
            _ref_set_cell(ws, current_row, col_idx, ws.cell(row=current_row, column=col_idx).value or "",
                           font=_REF_TOTAL_FONT, alignment=ALIGN_CENTER)
        ws.row_dimensions[current_row].height = 21.75
        current_row += 1

    ws.cell(row=current_row, column=10).value = "Total Per Unit"
    ws.cell(row=current_row, column=11).value = grand_total
    for col_idx in range(1, NUM_PROD_RUN_COLS + 1):
        _ref_set_cell(ws, current_row, col_idx, ws.cell(row=current_row, column=col_idx).value or "",
                       font=_REF_TOTAL_FONT, alignment=ALIGN_CENTER)
    ws.row_dimensions[current_row].height = 21.75

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)

    safe_name = prod["name"].replace(" ", "_").replace("/", "-")
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={safe_name}_x{quantity}_production_run.xlsx"},
    )


# ─────────────────────────────────────────────────────────────────────────────
# PROCUREMENT EXPORT  (compare BOM requirements vs stock)
# ─────────────────────────────────────────────────────────────────────────────

_PROC_COLUMNS = [
    "S.No", "SS.No", "Part /Value Number", "Package", "Designator",
    "Quantity", "Req. Qty", "Present Stock", "Remaining Stock",
    "Vendor", "Code", "Unit Price", "Tier Price", "Total Price", "Remark",
]
_NUM_PROC_COLS = len(_PROC_COLUMNS)

_PROC_COL_WIDTHS = [7, 7, 28, 16, 28, 10, 12, 12, 14, 18, 16, 14, 14, 16, 20]


def _proc_rows_for_item(item: dict, quantity: int):
    """Build procurement data rows from a merged BOM item."""
    attrs = item.get("component_attributes") or {}
    is_dnm = item.get("is_dnm", False)
    per_unit_qty = item.get("quantity_required") or 0
    req_qty = per_unit_qty * quantity
    stock = item.get("quantity_in_stock") or 0
    remaining = stock - req_qty

    unit_price = item.get("preferred_unit_price")
    try:
        unit_price = float(unit_price) if unit_price is not None else None
    except (TypeError, ValueError):
        unit_price = None
    total_price = (req_qty * unit_price) if unit_price is not None else None

    if is_dnm:
        need_to_buy = 0
        stock_display = "DO NOT MOUNT"
        remaining_display = ""
    else:
        need_to_buy = max(0, -remaining) if isinstance(remaining, (int, float)) else 0
        stock_display = stock
        remaining_display = remaining

    # Use tier pricing for the purchase quantity
    tiers = item.get("vendor_pricing_tiers") or item.get("pricing_tiers")
    if isinstance(tiers, str):
        try:
            import json as _j
            tiers = _j.loads(tiers)
        except Exception:
            tiers = None
    tier_price = _get_tiered_price(tiers, need_to_buy) if need_to_buy > 0 else None
    buy_unit_price = tier_price if tier_price is not None else unit_price
    buy_total = (need_to_buy * buy_unit_price) if buy_unit_price is not None else None

    return {
        "part_value": "DNM" if is_dnm else (attrs.get("Identifier / Name") or attrs.get("Part / Value") or item.get("display_code") or ""),
        "package": attrs.get("Package") or "",
        "designator": item.get("reference_designators") or "",
        "per_unit_qty": per_unit_qty,
        "req_qty": req_qty,
        "stock": stock_display,
        "remaining": remaining_display,
        "need_to_buy": need_to_buy,
        "buy_total": buy_total,
        "vendor": item.get("preferred_vendor_name") or "",
        "code": item.get("vendor_part_number") or item.get("display_code") or "",
        "unit_price": unit_price,
        "tier_price": tier_price,
        "buy_unit_price": buy_unit_price,
        "total_price": total_price,
        "type_name": (item.get("component_type_name") or "OTHER").upper(),
        "is_dnm": is_dnm,
    }


def _write_procurement_sheet(ws, prod_name: str, quantity: int, groups: dict, need_to_buy_only: bool = False):
    """Write procurement data to a worksheet in the reference format."""
    ALIGN_CENTER = Alignment(horizontal="center", vertical="center")

    if need_to_buy_only:
        columns = [
            "S.No", "SS.No", "Part /Value Number", "Package", "Designator",
            "Req. Qty", "In Stock", "Min to Buy",
            "Vendor", "Code", "Unit Price", "Tier Price", "Buy Total", "Remark",
        ]
        num_cols = len(columns)
        col_widths = [7, 7, 28, 16, 28, 12, 10, 12, 18, 16, 14, 14, 16, 20]
    else:
        columns = [
            "S.No", "SS.No", "Part /Value Number", "Package", "Designator",
            "Quantity", "Req. Qty", "Present Stock", "Remaining Stock",
            "Vendor", "Code", "Unit Price", "Tier Price", "Total Price", "Remark",
        ]
        num_cols = len(columns)
        col_widths = [7, 7, 28, 16, 28, 10, 12, 12, 14, 18, 16, 14, 14, 16, 20]

    for i, w in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    ws.row_dimensions[1].height = 21.75
    ws.row_dimensions[2].height = 21.75
    ws.row_dimensions[3].height = 21.75

    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=num_cols)
    _ref_set_cell(ws, 1, 1, "SWASEMI", font=_REF_TITLE_FONT, alignment=ALIGN_CENTER)

    subtitle = f"{prod_name} — Procurement (Run of {quantity})"
    if need_to_buy_only:
        subtitle += " [Need to Buy]"
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=num_cols)
    _ref_set_cell(ws, 2, 1, subtitle, font=_REF_TITLE_FONT, alignment=ALIGN_CENTER)

    for col_idx, header in enumerate(columns, start=1):
        _ref_set_cell(ws, 3, col_idx, header, font=_REF_HEADER_FONT, alignment=ALIGN_CENTER)

    current_row = 4
    global_sno = 0
    grand_total = 0.0

    for type_name in sorted(groups.keys()):
        items = groups[type_name]

        ws.merge_cells(start_row=current_row, start_column=1, end_row=current_row, end_column=num_cols)
        _ref_set_cell(ws, current_row, 1, type_name,
                       font=_REF_SECTION_FONT, alignment=ALIGN_CENTER)
        current_row += 1

        for ss_no, entry in enumerate(items, start=1):
            global_sno += 1

            if need_to_buy_only:
                raw_vals = [
                    global_sno,
                    ss_no,
                    entry["part_value"],
                    entry["package"],
                    entry["designator"],
                    entry["req_qty"],
                    entry["stock"],
                    entry["need_to_buy"],
                    entry["vendor"],
                    entry["code"],
                    _format_rupee(entry["unit_price"]),
                    _format_rupee(entry["tier_price"]),
                    _format_rupee(entry["buy_total"]),
                    "",
                ]
            else:
                remark = ""
                if entry["is_dnm"]:
                    remark = "DO NOT MOUNT"
                elif isinstance(entry["remaining"], (int, float)) and entry["remaining"] < 0:
                    remark = f"SHORTAGE {-entry['remaining']}"
                elif entry["remaining"] == 0:
                    remark = "EXACT"
                raw_vals = [
                    global_sno,
                    ss_no,
                    entry["part_value"],
                    entry["package"],
                    entry["designator"],
                    entry["per_unit_qty"],
                    entry["req_qty"],
                    entry["stock"],
                    entry["remaining"],
                    entry["vendor"],
                    entry["code"],
                    _format_rupee(entry["unit_price"]),
                    _format_rupee(entry["tier_price"]),
                    _format_rupee(entry["total_price"]),
                    remark,
                ]

            for col_idx, val in enumerate(raw_vals, start=1):
                _ref_set_cell(ws, current_row, col_idx, val,
                               font=_REF_DATA_FONT, border=_INV_CELL_BORDER, alignment=ALIGN_CENTER)
            ws.row_dimensions[current_row].height = 15.75 if ss_no > 1 else 21.75
            current_row += 1

            if not entry["is_dnm"]:
                price = entry["buy_total"] if need_to_buy_only else entry["total_price"]
                if price is not None:
                    grand_total += price

    # Grand total row
    total_col = 13 if need_to_buy_only else 14
    ws.cell(row=current_row, column=total_col - 1).value = "Total"
    ws.cell(row=current_row, column=total_col).value = grand_total
    for col_idx in range(1, num_cols + 1):
        _ref_set_cell(ws, current_row, col_idx, ws.cell(row=current_row, column=col_idx).value or "",
                       font=_REF_TOTAL_FONT, alignment=ALIGN_CENTER)
    ws.row_dimensions[current_row].height = 21.75


@router.get("/product/{product_id}/procurement")
async def export_procurement(
    product_id: str,
    quantity: int = 1,
    db: AsyncSession = Depends(get_db),
):
    from fastapi import HTTPException as _HTTPException

    try:
        uuid.UUID(product_id)
    except ValueError:
        raise _HTTPException(status_code=404, detail="Product not found")

    if quantity < 1:
        raise _HTTPException(status_code=400, detail="Quantity must be at least 1")

    prod_res = await db.execute(
        text("SELECT id, name, attributes FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id},
    )
    prod_row = prod_res.fetchone()
    if not prod_row:
        raise _HTTPException(status_code=404, detail="Product not found")

    prod = dict(prod_row._mapping)
    raw_attrs = prod.get("attributes") or {}
    if isinstance(raw_attrs, str):
        raw_attrs = json.loads(raw_attrs)
    bom_refs = raw_attrs.get("bom_refs") or []
    if not bom_refs:
        raise _HTTPException(status_code=400, detail="Product has no linked BOMs")

    all_items = []
    for bid in bom_refs:
        try:
            uuid.UUID(bid)
        except ValueError:
            continue
        items_res = await db.execute(
            text("""
                SELECT
                    bi.id,
                    bi.component_id,
                    bi.quantity_required,
                    bi.reference_designators,
                    bi.is_dnm,
                    COALESCE(bi.component_type_name, t.name) AS component_type_name,
                    c.display_code,
                    c.attributes AS component_attributes,
                    COALESCE(NULLIF(TRIM(c.attributes->>'Available Qty'), '')::integer, 0) AS quantity_in_stock,
                    v.name       AS preferred_vendor_name,
                    cv.unit_price    AS preferred_unit_price,
                    cv.currency      AS preferred_currency,
                    cv.vendor_part_number AS vendor_part_number,
                    cv.lead_time_days,
                    cv.datasheet_url,
                    cv.notes AS vendor_notes,
                    cv.pricing_tiers AS vendor_pricing_tiers
                FROM bom_items bi
                LEFT JOIN components c   ON bi.component_id = c.id
                LEFT JOIN component_types t ON c.type_id = t.id
                LEFT JOIN component_vendors cv ON cv.component_id = c.id AND cv.is_preferred = TRUE
                LEFT JOIN vendors v ON v.id = cv.vendor_id
                WHERE bi.bom_id = CAST(:bid AS UUID)
                ORDER BY COALESCE(bi.component_type_name, t.name) ASC, c.display_code ASC
            """),
            {"bid": bid},
        )
        for row in items_res.fetchall():
            d = dict(row._mapping)
            attrs = d.get("component_attributes") or {}
            if isinstance(attrs, str):
                attrs = json.loads(attrs)
            d["component_attributes"] = attrs
            all_items.append(d)

    if not all_items:
        raise _HTTPException(status_code=400, detail="No items found in linked BOMs")

    merged_items = _merge_bom_items(all_items)
    proc_items = [_proc_rows_for_item(item, quantity) for item in merged_items]

    # Group by type_name
    groups = defaultdict(list)
    for pi in proc_items:
        groups[pi["type_name"]].append(pi)

    wb = Workbook()

    # ---- Sheet 1: Full Procurement ----
    ws1 = wb.active
    ws1.title = "Procurement"
    _write_procurement_sheet(ws1, prod["name"], quantity, groups, need_to_buy_only=False)

    # ---- Sheet 2: Need to Buy ----
    ws2 = wb.create_sheet("Need to Buy")
    _write_procurement_sheet(ws2, prod["name"], quantity, groups, need_to_buy_only=True)

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)

    safe_name = prod["name"].replace(" ", "_").replace("/", "-")
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={safe_name}_x{quantity}_procurement.xlsx"},
    )
