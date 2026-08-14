import os
import re
import uuid
import shutil
import zipfile
import io
from typing import Any

from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from database.postgres_db import get_db
from Security.current_user import get_current_user
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



# Single local storage root — structured subfolders are created automatically on upload:
#   uploads/components/<component>/<category>/  — component files (symbol / footprint / 3d_model / datasheet / other)
#   uploads/products/<product>/<category>/...   — product files (hardware / firmware / mechanical)
#   uploads/docs/                               — PCB / schematic / Gerber docs
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

PRODUCTS_DIR = os.path.join(UPLOAD_DIR, "products")
COMPONENTS_DIR = os.path.join(UPLOAD_DIR, "components")
DOCS_DIR = os.path.join(UPLOAD_DIR, "docs")
for _d in (UPLOAD_DIR, PRODUCTS_DIR, COMPONENTS_DIR, DOCS_DIR):
    os.makedirs(_d, exist_ok=True)

# Legacy altium storage location — kept only for reading previously uploaded files
ALTIUM_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "altium_uploads")


def _sanitize_category(category: str | None) -> str:
    """Normalize a category into a safe subfolder name; falls back to 'other'."""
    if not category:
        return "other"
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "-", category).strip("-_")
    return cleaned[:50] or "other"

async def _get_component_slug(db: AsyncSession, component_id: str) -> str:
    """Get a filesystem-safe directory slug from component's name. Falls back to component_id (UUID)."""
    result = await db.execute(
        text("SELECT display_code, attributes FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": component_id}
    )
    row = result.fetchone()
    if not row:
        return component_id
    display_code = row[0] or ""
    attrs = row[1] or {}
    name = attrs.get("Identifier / Name", "") or display_code or ""
    if not name:
        return component_id
    slug = name.replace("/", "-").replace("\\", "-").replace(":", "-")
    slug = slug.replace("*", "-").replace("?", "-").replace('"', "-")
    slug = slug.replace("<", "-").replace(">", "-").replace("|", "-")
    slug = re.sub(r'\s+', '_', slug)
    slug = re.sub(r'-+', '-', slug)
    slug = slug.strip('-_ ')
    return slug[:100] if slug else component_id


class ComponentFileCreate(BaseModel):
    component_id: str
    file_name: str
    file_url: str
    file_type: str
    file_size_bytes: int
    uploaded_by: str
    file_category: str = "other"


router = APIRouter(prefix="/component-files", tags=["Component Files"])


@router.post("/", status_code=status.HTTP_201_CREATED)
async def add_file(payload: ComponentFileCreate, db: AsyncSession = Depends(get_db)):
    check = await db.execute(
        text("SELECT id FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": payload.component_id}
    )
    if not check.fetchone():
        raise HTTPException(status_code=404, detail="Component not found")

    query = text("""
        INSERT INTO component_documents
            (component_id, file_name, file_url, file_type, file_size_bytes, uploaded_by, file_category)
        VALUES
            (CAST(:component_id AS UUID), :file_name, :file_url,
             :file_type, :file_size_bytes, CAST(:uploaded_by AS UUID), :file_category)
        RETURNING id, component_id, file_name, file_url, file_type,
                  file_size_bytes, uploaded_by, created_at, file_category;
    """)
    try:
        result = await db.execute(query, {
            "component_id":    payload.component_id,
            "file_name":       payload.file_name,
            "file_url":        payload.file_url,
            "file_type":       payload.file_type,
            "file_size_bytes": payload.file_size_bytes,
            "uploaded_by":     payload.uploaded_by,
            "file_category":   payload.file_category,
        })
        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_file(
    component_id: str = Form(...),
    file: UploadFile = File(...),
    category: str = Form("other"),
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
):
    check = await db.execute(
        text("SELECT id FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": component_id}
    )
    if not check.fetchone():
        raise HTTPException(status_code=404, detail="Component not found")

    slug = await _get_component_slug(db, component_id)
    doc_id = str(uuid.uuid4())
    original_name = file.filename or "unknown"
    ext = os.path.splitext(original_name)[1]
    stored_name = original_name
    category_dir = _sanitize_category(category)
    comp_dir = os.path.join(COMPONENTS_DIR, slug, category_dir)
    os.makedirs(comp_dir, exist_ok=True)
    file_path = os.path.join(comp_dir, stored_name)

    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    file_size = os.path.getsize(file_path)
    user_id = str(current_user["id"])

    query = text("""
        INSERT INTO component_documents
            (id, component_id, file_name, file_url, file_type, file_size_bytes, uploaded_by, file_category)
        VALUES
            (CAST(:id AS UUID), CAST(:component_id AS UUID), :file_name, :file_url,
             :file_type, :file_size_bytes, CAST(:uploaded_by AS UUID), :file_category)
        RETURNING id, component_id, file_name, file_url, file_type,
                  file_size_bytes, uploaded_by, created_at, file_category;
    """)
    try:
        result = await db.execute(query, {
            "id":              doc_id,
            "component_id":    component_id,
            "file_name":       file.filename or stored_name,
            "file_url":        f"/component-files/download/{doc_id}",
            "file_type":       file.content_type or "application/octet-stream",
            "file_size_bytes": file_size,
            "uploaded_by":     user_id,
            "file_category":   category,
        })
        await db.commit()
        row = dict(result.fetchone()._mapping)
        row["download_url"] = f"/component-files/download/{row['id']}"

        return row
    except Exception as e:
        await db.rollback()
        if os.path.exists(file_path):
            os.remove(file_path)
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/download/{file_id}")
async def download_file(file_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT id, component_id, file_name, file_url, file_type, file_size_bytes, file_category
            FROM component_documents WHERE id = CAST(:fid AS UUID)
        """),
        {"fid": file_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")

    data = dict(row._mapping)
    slug = await _get_component_slug(db, data["component_id"])
    file_path = _resolve_path(file_id, data["component_id"], data["file_name"], slug, data.get("file_category"))
    if not file_path:
        raise HTTPException(status_code=404, detail="File not found on disk")

    return FileResponse(
        path=file_path,
        filename=data["file_name"],
        media_type=data["file_type"],
    )


@router.get("/download-zip/{component_id}")
async def download_component_zip(component_id: str, db: AsyncSession = Depends(get_db)):
    """Download all files of a component as a single ZIP archive."""
    check = await db.execute(
        text("SELECT display_code, attributes FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": component_id}
    )
    row = check.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Component not found")

    display_code = row[0] or ""
    attrs = row[1] or {}
    component_name = (attrs.get("Identifier / Name", "") or display_code or "component")
    component_name = re.sub(r'[\\/:*?"<>|]+', '-', component_name).strip(" .") or "component"

    result = await db.execute(
        text("""
            SELECT id, component_id, file_name, file_type, file_size_bytes, file_category
            FROM component_documents WHERE component_id = CAST(:cid AS UUID)
        """),
        {"cid": component_id}
    )
    rows = [dict(r._mapping) for r in result.fetchall()]
    if not rows:
        raise HTTPException(status_code=404, detail="No files found for this component")

    slug = await _get_component_slug(db, component_id)
    buffer = io.BytesIO()
    added = 0
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for data in rows:
            cat = _sanitize_category(data.get("file_category"))
            file_path = _resolve_path(
                data["id"], component_id, data["file_name"], slug, cat
            )
            if not file_path or not os.path.exists(file_path):
                continue
            # Preserve folder structure: <category>/<filename>, flattening duplicates
            arcname = f"{cat}/{os.path.basename(data['file_name'])}"
            zf.write(file_path, arcname)
            added += 1

    if added == 0:
        raise HTTPException(status_code=404, detail="No files found on disk")

    buffer.seek(0)
    zip_filename = f"{component_name}.zip"
    return StreamingResponse(
        buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{zip_filename}"'},
    )



@router.get("/{component_id}")
async def get_component_documents(component_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT cd.id, cd.component_id, cd.file_name, cd.file_url, cd.file_type,
                   cd.file_size_bytes, cd.uploaded_by, cd.created_at,
                   cd.file_category,
                   u.username AS uploaded_by_name
            FROM component_documents cd
            LEFT JOIN users u ON cd.uploaded_by = u.id
            WHERE cd.component_id = CAST(:cid AS UUID)
            ORDER BY cd.created_at DESC
        """),
        {"cid": component_id}
    )
    rows = [dict(row._mapping) for row in result.fetchall()]
    for r in rows:
        r["download_url"] = f"/component-files/download/{r['id']}"
        if r["file_size_bytes"]:
            r["file_size_display"] = format_file_size(r["file_size_bytes"])
        else:
            r["file_size_display"] = "Unknown"
    return rows


@router.delete("/{file_id}")
async def delete_file(file_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT id, component_id, file_name, file_category FROM component_documents WHERE id = CAST(:fid AS UUID)
        """),
        {"fid": file_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")

    data = dict(row._mapping)
    component_id_str = str(data["component_id"])
    slug = await _get_component_slug(db, component_id_str)
    stored_name = data["file_name"]
    category_dir = _sanitize_category(data.get("file_category"))
    file_path = _resolve_path(file_id, component_id_str, stored_name, slug, category_dir)
    if file_path and os.path.exists(file_path):
        os.remove(file_path)

    await db.execute(
        text("DELETE FROM component_documents WHERE id = CAST(:fid AS UUID)"),
        {"fid": file_id}
    )
    await db.commit()

    return {"message": "File deleted successfully", "id": file_id}


def _is_altium_lib(filename: str) -> bool:
    return os.path.splitext(filename)[1].lower() in (".schlib", ".pcblib", ".intlib")

def _resolve_path(file_id: str, component_id: str, filename: str, slug: str | None = None,
                  category: str | None = None) -> str | None:
    ext = os.path.splitext(filename)[1]
    category_dir = _sanitize_category(category)
    candidates = []
    # Check slug dirs first
    for base in (COMPONENTS_DIR, ALTIUM_DIR, UPLOAD_DIR):
        d = slug or component_id
        candidates.extend([
            os.path.join(base, d, category_dir, filename),
            os.path.join(base, str(component_id), category_dir, filename),
            os.path.join(base, d, filename),
            os.path.join(base, str(component_id), filename),
            os.path.join(base, filename),
            os.path.join(base, str(component_id), f"{file_id}{ext}"),
            os.path.join(base, f"{file_id}{ext}"),
        ])
    for p in candidates:
        if os.path.exists(p):
            return p
    # Recursive fallback: search any category subfolder under the component dir
    for base in (COMPONENTS_DIR, ALTIUM_DIR, UPLOAD_DIR):
        for d in (slug, component_id):
            if not d:
                continue
            dir_path = os.path.join(base, d)
            if not os.path.isdir(dir_path):
                continue
            for root, _, files in os.walk(dir_path):
                if filename in files:
                    return os.path.join(root, filename)
    return None

def format_file_size(bytes_val: int) -> str:
    if bytes_val < 1024:
        return f"{bytes_val} B"
    elif bytes_val < 1024 * 1024:
        return f"{bytes_val / 1024:.1f} KB"
    else:
        return f"{bytes_val / (1024 * 1024):.1f} MB"
