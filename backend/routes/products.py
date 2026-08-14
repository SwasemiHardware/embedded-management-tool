import os
import re
import json
import uuid
import shutil
from typing import Any, Dict

from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Query
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from database.postgres_db import get_db
from Security.current_user import get_current_user
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads", "products")
os.makedirs(UPLOAD_DIR, exist_ok=True)


class ProductCreate(BaseModel):
    name: str
    description: str | None = None
    attributes: Dict[str, Any] = {}


class ProductUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    attributes: Dict[str, Any] | None = None


router = APIRouter(prefix="/products", tags=["Products"])


@router.get("/")
async def list_products(db: AsyncSession = Depends(get_db)):
    result = await db.execute(text("""
        SELECT id, name, description, attributes, created_at, updated_at
        FROM products
        ORDER BY created_at DESC
    """))
    return [dict(row._mapping) for row in result.fetchall()]


@router.get("/{product_id}")
async def get_product(product_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("SELECT id, name, description, attributes, created_at, updated_at FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    return dict(row._mapping)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_product(payload: ProductCreate, db: AsyncSession = Depends(get_db)):
    query = text("""
        INSERT INTO products (name, description, attributes)
        VALUES (:name, :description, :attributes)
        RETURNING id, name, description, attributes, created_at, updated_at
    """)
    try:
        result = await db.execute(query, {
            "name": payload.name,
            "description": payload.description,
            "attributes": json.dumps(payload.attributes),
        })
        await db.commit()
        return dict(result.fetchone()._mapping)
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.put("/{product_id}")
async def update_product(product_id: str, payload: ProductUpdate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(
        text("SELECT id, name, description, attributes FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id}
    )
    row = existing.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")

    data = dict(row._mapping)
    new_name = payload.name if payload.name is not None else data["name"]
    new_desc = payload.description if payload.description is not None else data["description"]
    new_attrs = json.dumps(payload.attributes) if payload.attributes is not None else json.dumps(data.get("attributes", {}))

    query = text("""
        UPDATE products SET name = :name, description = :description, attributes = :attributes, updated_at = NOW()
        WHERE id = CAST(:pid AS UUID)
        RETURNING id, name, description, attributes, created_at, updated_at
    """)
    try:
        result = await db.execute(query, {
            "pid": product_id,
            "name": new_name,
            "description": new_desc,
            "attributes": new_attrs,
        })
        product_row = dict(result.fetchone()._mapping)

        await db.commit()
        return product_row
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/{product_id}")
async def delete_product(product_id: str, db: AsyncSession = Depends(get_db)):
    prod = await db.execute(
        text("SELECT id, name FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id}
    )
    row = prod.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    prod_name = _product_folder_name(row["name"])

    await db.execute(
        text("DELETE FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id}
    )
    await db.commit()

    # Clean up files on disk (both old and new paths)
    for d in [prod_name, product_id]:
        comp_dir = os.path.join(UPLOAD_DIR, d)
        if os.path.exists(comp_dir):
            shutil.rmtree(comp_dir, ignore_errors=True)

    return {"message": "Product deleted successfully"}


# --- File Management ---

def _file_type_dir(filename: str) -> str:
    ext = os.path.splitext(filename)[1].lstrip(".").lower()
    return ext or "unknown"


def _product_folder_name(name: str) -> str:
    s = re.sub(r'[^\w\-]', '_', name).strip('_').lower()
    return s or "product"


VALID_CATEGORIES = {"hardware", "firmware", "mechanical"}


@router.post("/{product_id}/files/upload/{category}", status_code=status.HTTP_201_CREATED)
async def upload_product_file(
    product_id: str,
    category: str,
    file: UploadFile = File(...),
    directory: str = Form(""),
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
):
    category = category.strip().lower()
    if category not in VALID_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Invalid category. Must be one of: {', '.join(VALID_CATEGORIES)}")

    prod = await db.execute(
        text("SELECT id, name FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id}
    )
    prod_row = prod.mappings().first()
    if not prod_row:
        raise HTTPException(status_code=404, detail="Product not found")

    file_id = str(uuid.uuid4())
    original_name = os.path.basename(file.filename or f"file_{file_id}")
    folder_name = _product_folder_name(prod_row["name"])
    directory = directory.strip().strip("/\\").replace("\\", "/")

    # Store the file locally on disk (no GitHub sync)
    content = await file.read()
    file_dir = os.path.join(UPLOAD_DIR, folder_name, category, *([directory] if directory else []))
    os.makedirs(file_dir, exist_ok=True)
    file_path = os.path.join(file_dir, original_name)
    with open(file_path, "wb") as f:
        f.write(content)

    file_size = len(content)
    user_id = str(current_user["id"])

    query = text("""
        INSERT INTO product_documents
            (product_id, file_name, file_category, file_directory, file_url, file_type, file_size_bytes, uploaded_by)
        VALUES
            (CAST(:product_id AS UUID), :file_name, :category, :directory, :file_url,
             :file_type, :file_size_bytes, CAST(:uploaded_by AS UUID))
        RETURNING id, product_id, file_name, file_category, file_directory, file_url, file_type,
                  file_size_bytes, uploaded_by, created_at
    """)
    try:
        result = await db.execute(query, {
            "product_id":    product_id,
            "file_name":     original_name,
            "category":      category,
            "directory":     directory,
            "file_url":      f"/products/files/download/{file_id}",
            "file_type":     file.content_type or "application/octet-stream",
            "file_size_bytes": file_size,
            "uploaded_by":   user_id,
        })
        await db.commit()
        row = dict(result.fetchone()._mapping)
        row["download_url"] = f"/products/files/download/{row['id']}"
        return row
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{product_id}/files")
async def get_product_documents(product_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT pd.id, pd.product_id, pd.file_name, pd.file_category, pd.file_directory,
                   pd.file_url, pd.file_type, pd.file_size_bytes, pd.uploaded_by, pd.created_at,
                   u.username AS uploaded_by_name
            FROM product_documents pd
            LEFT JOIN users u ON pd.uploaded_by = u.id
            WHERE pd.product_id = CAST(:pid AS UUID)
            ORDER BY pd.created_at DESC
        """),
        {"pid": product_id}
    )
    rows = [dict(row._mapping) for row in result.fetchall()]
    for r in rows:
        r["download_url"] = f"/products/files/download/{r['id']}"
        if r["file_size_bytes"]:
            r["file_size_display"] = format_file_size(r["file_size_bytes"])
        else:
            r["file_size_display"] = "Unknown"
    return rows


@router.delete("/{product_id}/files/{category}")
async def delete_product_folder(
    product_id: str,
    category: str,
    directory: str = Query(""),
    db: AsyncSession = Depends(get_db),
):
    prod = await db.execute(
        text("SELECT name FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": product_id}
    )
    prod_row = prod.fetchone()
    if not prod_row:
        raise HTTPException(status_code=404, detail="Product not found")

    folder_name = _product_folder_name(prod_row[0])
    directory = directory.strip().strip("/\\").replace("\\", "/")

    dir_exact = directory
    dir_pattern = directory + "/%" if directory else ""
    result = await db.execute(
        text("""
            SELECT id, file_name FROM product_documents
            WHERE product_id = CAST(:pid AS UUID)
            AND file_category = :cat
            AND (:dir = '' OR file_directory = :dir_exact OR file_directory LIKE :dir_pattern)
        """),
        {"pid": product_id, "cat": category, "dir": directory, "dir_exact": dir_exact, "dir_pattern": dir_pattern}
    )
    rows = result.fetchall()
    if not rows:
        raise HTTPException(status_code=404, detail="No files found in this directory")

    await db.execute(
        text("""
            DELETE FROM product_documents
            WHERE product_id = CAST(:pid AS UUID)
            AND file_category = :cat
            AND (:dir = '' OR file_directory = :dir_exact OR file_directory LIKE :dir_pattern)
        """),
        {"pid": product_id, "cat": category, "dir": directory, "dir_exact": dir_exact, "dir_pattern": dir_pattern}
    )
    await db.commit()

    # Remove the files from local disk (no GitHub sync)
    for name in (folder_name, str(product_id)):
        local_dir = os.path.join(UPLOAD_DIR, name, category, *([directory] if directory else []))
        if os.path.isdir(local_dir):
            shutil.rmtree(local_dir, ignore_errors=True)

    file_ids = [str(row[0]) for row in rows]
    return {"message": f"Deleted {len(rows)} file(s)", "ids": file_ids, "count": len(rows)}


@router.get("/files/download/{file_id}")
async def download_product_file(file_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        text("""
            SELECT id, product_id, file_name, file_category, file_directory, file_url, file_type, file_size_bytes
            FROM product_documents WHERE id = CAST(:fid AS UUID)
        """),
        {"fid": file_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")

    data = dict(row._mapping)
    file_name = data["file_name"]
    category = data.get("file_category") or ""
    directory = (data.get("file_directory") or "").strip("/\\").replace("\\", "/")

    # Look up product name for folder path
    prod = await db.execute(
        text("SELECT name FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": data["product_id"]}
    )
    prod_name = prod.fetchone()
    folder_name = _product_folder_name(prod_name[0]) if prod else "unknown"
    parts = [p for p in [folder_name, category, directory] if p]
    cat_path = os.path.join(*parts)

    # Local disk (name + category based folder)
    prod_dir = os.path.join(UPLOAD_DIR, cat_path)
    file_path = os.path.join(prod_dir, file_name)

    if not os.path.exists(file_path):
        # Fallback: old product_id + type structure
        type_dir = _file_type_dir(file_name)
        prod_dir_old = os.path.join(UPLOAD_DIR, str(data["product_id"]), type_dir)
        old_path = os.path.join(UPLOAD_DIR, str(data["product_id"]), f"{file_id}{os.path.splitext(file_name)[1]}")
        if os.path.exists(old_path):
            file_path = old_path
        elif os.path.isdir(prod_dir_old):
            for f in os.listdir(prod_dir_old):
                if f.endswith(os.path.splitext(file_name)[1]) and file_id in f:
                    file_path = os.path.join(prod_dir_old, f)
                    break
            else:
                raise HTTPException(status_code=404, detail="File not found")
        else:
            raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(
        path=file_path,
        filename=data["file_name"],
        media_type=data["file_type"],
    )


@router.delete("/files/{file_id}")
async def delete_product_file(
    file_id: str,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        text("""
            SELECT id, product_id, file_name, file_category, file_directory FROM product_documents WHERE id = CAST(:fid AS UUID)
        """),
        {"fid": file_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")

    data = dict(row._mapping)
    file_name = data["file_name"]
    category = data.get("file_category") or ""
    directory = (data.get("file_directory") or "").strip("/\\").replace("\\", "/")

    # Look up product name for folder path
    prod = await db.execute(
        text("SELECT name FROM products WHERE id = CAST(:pid AS UUID)"),
        {"pid": data["product_id"]}
    )
    prod_name = prod.fetchone()
    folder_name = _product_folder_name(prod_name[0]) if prod else "unknown"
    parts = [p for p in [folder_name, category, directory] if p]
    cat_path = os.path.join(*parts)

    prod_dir = os.path.join(UPLOAD_DIR, cat_path)
    file_path = os.path.join(prod_dir, file_name)
    if not os.path.exists(file_path):
        # Fallback: old product_id + type structure
        type_dir = _file_type_dir(file_name)
        prod_dir_old = os.path.join(UPLOAD_DIR, str(data["product_id"]), type_dir)
        old_path = os.path.join(UPLOAD_DIR, str(data["product_id"]), f"{file_id}{os.path.splitext(file_name)[1]}")
        if os.path.exists(old_path):
            file_path = old_path
        elif os.path.isdir(prod_dir_old):
            for f in os.listdir(prod_dir_old):
                if f.endswith(os.path.splitext(file_name)[1]) and file_id in f:
                    file_path = os.path.join(prod_dir_old, f)
                    break
    if os.path.exists(file_path):
        os.remove(file_path)

    await db.execute(
        text("DELETE FROM product_documents WHERE id = CAST(:fid AS UUID)"),
        {"fid": file_id}
    )
    await db.commit()

    return {"message": "File deleted successfully", "id": file_id}


def format_file_size(bytes_val: int) -> str:
    if bytes_val < 1024:
        return f"{bytes_val} B"
    elif bytes_val < 1024 * 1024:
        return f"{bytes_val / 1024:.1f} KB"
    else:
        return f"{bytes_val / (1024 * 1024):.1f} MB"
