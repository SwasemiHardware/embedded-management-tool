import os
import io
import re
import sys
import json
import uuid
import shutil
import tempfile
from pathlib import Path

from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from fastapi.responses import FileResponse, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from database.postgres_db import get_db

from ..component_files import _resolve_path, _is_altium_lib, _get_component_slug, COMPONENTS_DIR, ALTIUM_DIR, UPLOAD_DIR, DOCS_DIR

import logging
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'

logger = logging.getLogger(__name__)


router = APIRouter(prefix="/altium", tags=["Altium Preview"])


def _is_uuid_stem(filename: str) -> bool:
    stem = filename.rsplit(".", 1)[0] if "." in filename else filename
    try:
        uuid.UUID(stem)
        return True
    except ValueError:
        return False


def _render_svg(comp, max_dim=800):
    import svgwrite

    # Force all pins to show name and designator regardless of library flags
    for rec in comp.Records:
        if type(rec).__name__ in ('SchPin',):
            rec.show_name = True
            rec.show_designator = True
            rec.is_drawable = True

    # Sort records so shapes draw before text (text on top)
    TEXT_TYPES = {'SchPin', 'SchDesignator', 'SchLabel'}
    comp.Records.sort(key=lambda r: 1 if type(r).__name__ in TEXT_TYPES else 0)

    w = max(float(getattr(comp, 'Width', 100)), 100)
    h = max(float(getattr(comp, 'Height', 100)), 100)
    scale = min(max_dim / w, max_dim / h)
    draw_w = int(w * scale)
    draw_h = int(h * scale)
    dwg = svgwrite.Drawing()
    dwg['viewBox'] = f'0 0 {draw_w} {draw_h}'
    dwg['preserveAspectRatio'] = 'xMidYMid meet'
    dwg.attribs['style'] = 'max-width:100%;height:auto'
    comp.draw_svg(dwg, draw_w, draw_h, draw_designator=True)
    return dwg.tostring()


@router.get("/sync-preview/{component_id}")
async def sync_preview(component_id: str, db: AsyncSession = Depends(get_db)):
    # 1. verify component exists
    result = await db.execute(
        text("SELECT id FROM components WHERE id = CAST(:cid AS UUID)"),
        {"cid": component_id}
    )
    if not result.fetchone():
        raise HTTPException(status_code=404, detail="Component not found")

    # 2. get component slug for human-readable directory names
    slug = await _get_component_slug(db, component_id)

    # 3. clean up duplicate DB records (same component_id + file_name)
    await db.execute(
        text("""
            DELETE FROM component_documents
            WHERE id IN (
                SELECT id FROM (
                    SELECT id, ROW_NUMBER() OVER (
                        PARTITION BY component_id, file_name ORDER BY id
                    ) AS rn
                    FROM component_documents
                    WHERE component_id = CAST(:cid AS UUID)
                ) sub WHERE rn > 1
            )
        """),
        {"cid": component_id}
    )
    await db.commit()

    # 4. list files from local disk — prefer new uploads/components, then legacy folders
    local_files = []
    for base_dir, prefix in (
        (COMPONENTS_DIR, "uploads/components"),
        (ALTIUM_DIR, "altium_uploads"),
        (UPLOAD_DIR, "uploads"),
    ):
        for subdir in (slug, component_id):
            comp_dir = os.path.join(base_dir, subdir)
            if not os.path.isdir(comp_dir):
                continue
            for root, _, files in os.walk(comp_dir):
                for fname in sorted(files):
                    if fname.startswith("."):
                        continue
                    rel = os.path.relpath(os.path.join(root, fname), os.path.join(base_dir, subdir))
                    local_files.append(f"{prefix}/{subdir}/{rel}")

    all_files = local_files

    # Deduplicate by filename: if same file appears in both slug and UUID subdirs,
    # prefer the slug path (human-readable)
    seen_fnames = {}
    deduped = []
    for fp in all_files:
        fname = os.path.basename(fp)
        if fname not in seen_fnames:
            seen_fnames[fname] = fp
            deduped.append(fp)
        else:
            existing = seen_fnames[fname]
            def _path_score(p):
                s = 0
                if p.startswith("uploads/components/"):
                    s += 3
                elif p.startswith("altium_uploads/"):
                    s += 2
                else:
                    s += 1
                if p.split("/")[-2] == slug:
                    s += 1
                return s
            if _path_score(fp) > _path_score(existing):
                deduped.remove(existing)
                seen_fnames[fname] = fp
                deduped.append(fp)
    all_files = deduped

    # Filter out files whose stem is a UUID (legacy artifacts with UUID names)
    all_files = [fp for fp in all_files if not _is_uuid_stem(os.path.basename(fp))]

    results = []

    for rel_path in all_files:
        fname = os.path.basename(rel_path)
        ext = os.path.splitext(fname)[1].lower()
        is_altium = ext in (".schlib", ".pcblib", ".intlib")

        # Determine file category
        if ext == ".schlib":
            file_category = "symbol"
        elif ext == ".pcblib":
            file_category = "footprint"
        elif ext == ".intlib":
            file_category = "symbol"
        elif ext in (".step", ".stp", ".stl", ".obj", ".3dm"):
            file_category = "3d_model"
        else:
            file_category = "other"

        # Determine the correct on-disk location — prefer uploads/components
        if rel_path.startswith("uploads/components/"):
            base_dir = COMPONENTS_DIR
        else:
            base_dir = ALTIUM_DIR  # legacy altium_uploads
        target_path = os.path.join(base_dir, slug, fname)
        uuid_path = os.path.join(base_dir, component_id, fname)
        new_components_path = os.path.join(COMPONENTS_DIR, slug, fname)
        new_components_uuid_path = os.path.join(COMPONENTS_DIR, component_id, fname)
        old_uploads_path = os.path.join(UPLOAD_DIR, slug, fname)
        old_uploads_uuid_path = os.path.join(UPLOAD_DIR, component_id, fname)
        new_components_cat_path = os.path.join(COMPONENTS_DIR, slug, file_category, fname)
        new_components_cat_uuid_path = os.path.join(COMPONENTS_DIR, component_id, file_category, fname)
        # Resolve the file for reading
        for candidate in (target_path, uuid_path, new_components_path, new_components_uuid_path,
                          old_uploads_path, old_uploads_uuid_path,
                          new_components_cat_path, new_components_cat_uuid_path):
            if os.path.exists(candidate):
                target_path = candidate
                break
        if not os.path.exists(target_path):
            continue

        file_size = os.path.getsize(target_path) if os.path.exists(target_path) else 0

        # Ensure DB record exists (try match by id first, then by filename)
        potential_id = fname.rsplit(".", 1)[0]
        try:
            uuid.UUID(potential_id)
            id_match_clause = "(id = CAST(:pid AS UUID) AND component_id = CAST(:cid AS UUID))"
            id_params = {"pid": potential_id}
        except ValueError:
            id_match_clause = "FALSE"
            id_params = {}
        db_result = await db.execute(
            text(f"""
                SELECT id, file_name FROM component_documents
                WHERE component_id = CAST(:cid AS UUID) AND file_name = :fname
                   OR {id_match_clause}
            """),
            {"cid": component_id, "fname": fname, **id_params}
        )
        row = db_result.fetchone()
        # Reuse existing record only if its file_name matches this file's name
        if row and row[1] == fname:
            doc_db_id = str(row[0])
        else:
            # If matched by UUID stem but name differs, it's a different file — create new record
            if row:
                logger.info("Name mismatch: DB has %s, disk has %s — creating separate record", row[1], fname)
            stem = fname.rsplit(".", 1)[0] if "." in fname else ""
            try:
                uuid.UUID(stem)
                doc_id = stem
            except ValueError:
                doc_id = str(uuid.uuid4())
            file_url = f"/component-files/download/{doc_id}"
            try:
                insert_result = await db.execute(
                    text("""
                        INSERT INTO component_documents
                            (id, component_id, file_name, file_url, file_type, file_size_bytes, file_category)
                        VALUES
                            (CAST(:id AS UUID), CAST(:component_id AS UUID), :file_name, :file_url,
                             :file_type, :file_size_bytes, :file_category)
                        ON CONFLICT (id) DO UPDATE SET
                            file_name = EXCLUDED.file_name,
                            file_url = EXCLUDED.file_url,
                            file_size_bytes = EXCLUDED.file_size_bytes,
                            file_category = EXCLUDED.file_category
                        RETURNING id
                    """),
                    {
                        "id": doc_id,
                        "component_id": component_id,
                        "file_name": fname,
                        "file_url": file_url,
                        "file_type": "application/octet-stream",
                        "file_size_bytes": file_size,
                        "file_category": file_category,
                    }
                )
                await db.commit()
                doc_db_id = str(insert_result.fetchone()[0])
            except Exception as e:
                await db.rollback()
                logger.warning("DB insert failed for %s: %s", fname, e)
                doc_db_id = None

        file_info = {
            "file_name": fname,
            "file_size": file_size,
            "file_category": file_category,
            "file_id": doc_db_id,
            "download_url": f"/component-files/download/{doc_db_id}" if doc_db_id else None,
        }

        # Parse Altium library and generate preview
        if is_altium and doc_db_id and os.path.exists(target_path):
            try:
                import svgwrite
                import pyaltiumlib
                import olefile

                components = []

                def _parse_one(path_or_stream, label):
                    lib = pyaltiumlib.read(label, path_or_stream) if isinstance(path_or_stream, io.BytesIO) else pyaltiumlib.read(path_or_stream)
                    for pname in lib.list_parts():
                        comp = lib.get_part(pname)
                        svg = _render_svg(comp)
                        meta = comp.read_meta() if hasattr(comp, "read_meta") else {}
                        components.append({
                            "name": pname,
                            "description": meta.get("Description", ""),
                            "svg": svg,
                        })

                if ext == ".intlib":
                    ole = olefile.OleFileIO(target_path)
                    for stream_name in ole.listdir():
                        name = "/".join(stream_name).lower()
                        if ".schlib" in name or ".pcblib" in name:
                            raw = ole.openstream("/".join(stream_name)).read()
                            _parse_one(io.BytesIO(raw), stream_name[-1])
                    ole.close()
                else:
                    _parse_one(target_path, fname)

                file_info["preview"] = {
                    "library_type": "schematic" if ext == ".schlib" else ("pcb" if ext == ".pcblib" else "integrated"),
                    "component_count": len(components),
                    "components": components,
                }
            except Exception as e:
                logger.warning("Failed to parse Altium library %s: %s", fname, e)
                file_info["preview"] = None

        results.append(file_info)

    return {"component_id": component_id, "files": results}


@router.get("/preview/{file_id}")
async def preview_file(file_id: str, db: AsyncSession = Depends(get_db)):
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
    if not _is_altium_lib(data["file_name"]):
        raise HTTPException(status_code=400, detail="Not a supported Altium library file (.SchLib / .PcbLib / .IntLib)")

    slug = await _get_component_slug(db, data["component_id"])
    file_path = _resolve_path(file_id, data["component_id"], data["file_name"], slug, data.get("file_category"))
    if not file_path:
        raise HTTPException(status_code=404, detail="File not found on disk")

    try:
        import svgwrite
        import pyaltiumlib
        import olefile

        ext = os.path.splitext(data["file_name"])[1].lower()
        library_type = "schematic" if ext == ".schlib" else ("pcb" if ext == ".pcblib" else "integrated")
        components = []

        def _parse_one(path_or_stream, label):
            lib = pyaltiumlib.read(label, path_or_stream) if isinstance(path_or_stream, io.BytesIO) else pyaltiumlib.read(path_or_stream)
            for pname in lib.list_parts():
                comp = lib.get_part(pname)
                svg = _render_svg(comp)
                meta = comp.read_meta() if hasattr(comp, "read_meta") else {}
                components.append({
                    "name": pname,
                    "description": meta.get("Description", ""),
                    "svg": svg,
                })

        if ext == ".intlib":
            ole = olefile.OleFileIO(file_path)
            for stream_name in ole.listdir():
                name = "/".join(stream_name).lower()
                if ".schlib" in name or ".pcblib" in name:
                    raw = ole.openstream("/".join(stream_name)).read()
                    label = stream_name[-1]
                    _parse_one(io.BytesIO(raw), label)
            ole.close()
        else:
            _parse_one(file_path, data["file_name"])

        return {
            "file_name": data["file_name"],
            "library_type": library_type,
            "component_count": len(components),
            "components": components,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse Altium library: {str(e)}")


DOC_UPLOAD_DIR = DOCS_DIR
DOC_MANIFEST = os.path.join(DOC_UPLOAD_DIR, "manifest.json")
os.makedirs(DOC_UPLOAD_DIR, exist_ok=True)

# Legacy doc storage — kept only for reading previously uploaded files
LEGACY_DOC_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "doc_uploads")


def _load_manifest():
    if os.path.exists(DOC_MANIFEST):
        with open(DOC_MANIFEST, "r") as f:
            return json.load(f)
    return {}


def _save_manifest(manifest):
    with open(DOC_MANIFEST, "w") as f:
        json.dump(manifest, f)


def _find_doc_path(doc_id):
    """Resolve a doc id to its on-disk file (supports original-name and legacy UUID storage)."""
    manifest = _load_manifest()
    info = manifest.get(doc_id)
    if info:
        stored = info.get("stored_name") or info.get("original_name")
        if stored:
            for base in (DOC_UPLOAD_DIR, LEGACY_DOC_DIR):
                p = os.path.join(base, stored)
                if os.path.exists(p):
                    return p, stored
    for base in (DOC_UPLOAD_DIR, LEGACY_DOC_DIR):
        if not os.path.isdir(base):
            continue
        for f in os.listdir(base):
            if f.startswith(doc_id):
                return os.path.join(base, f), f
    return None, None


GERBER_EXTS = {
    ".gbr", ".gbl", ".gtl", ".gbo", ".gto", ".gbs", ".gts", ".gbp", ".gtp",
    ".g2l", ".g3l", ".gko", ".gbrjob", ".pho", ".spl", ".zip",
    ".gm1", ".gm2", ".gm3", ".gm4", ".gm5", ".gm6", ".gm7", ".gm8",
    ".gm9", ".gm10", ".gm11", ".gm12", ".gm13", ".gm14", ".gm15", ".gm16",
    ".gml", ".gml1", ".gml2", ".gml3",
}
DRILL_EXTS = {".txt", ".drill", ".xln", ".drl", ".pin"}

DOC_EXTS = {".schdoc", ".pcbdoc"} | GERBER_EXTS


@router.post("/upload-doc")
async def upload_doc(file: UploadFile = File(...)):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in DOC_EXTS:
        raise HTTPException(status_code=400, detail="Only .SchDoc, .PcbDoc, and Gerber files (.gbr, .zip, etc.) are supported")
    doc_id = str(uuid.uuid4())
    original_name = os.path.basename(file.filename or f"doc_{doc_id}{ext}")
    stored_name = original_name
    path = os.path.join(DOC_UPLOAD_DIR, stored_name)
    with open(path, "wb") as f:
        shutil.copyfileobj(file.file, f)
    manifest = _load_manifest()
    if ext in GERBER_EXTS:
        file_type = "gerber"
    else:
        file_type = "schematic" if ext == ".schdoc" else "pcb"
    manifest[doc_id] = {"original_name": original_name, "stored_name": stored_name, "type": file_type}
    _save_manifest(manifest)

    return {
        "id": doc_id,
        "original_name": original_name,
        "stored_name": stored_name,
        "download_url": f"/altium/download-doc/{doc_id}",
    }


@router.get("/download-doc/{doc_id}")
async def download_doc(doc_id: str):
    path, f = _find_doc_path(doc_id)
    if path:
        media_type = "application/octet-stream"
        return FileResponse(path, media_type=media_type, filename=f)
    raise HTTPException(status_code=404, detail="File not found")


def _render_gerber_to_png(gbr_content_str, dpmm=20, color_scheme=None):
    import tempfile
    from pygerber.gerberx3.api.v2 import GerberFile
    from pygerber.gerberx3.renderer2.raster import ColorScheme
    gf = GerberFile.from_str(gbr_content_str)
    parsed = gf.parse()
    tmp = tempfile.NamedTemporaryFile(suffix='.png', delete=False)
    tmp.close()
    try:
        kwargs = {"dpmm": dpmm}
        if color_scheme is not None:
            kwargs["color_scheme"] = color_scheme
        parsed.render_raster(tmp.name, **kwargs)
        with open(tmp.name, "rb") as f:
            return f.read()
    finally:
        try:
            os.unlink(tmp.name)
        except Exception:
            pass

def _parse_aperture_shape(spec):
    import re as _re
    m = _re.match(r'C,([\d.]+)', spec)
    if m:
        return 'circle', float(m.group(1))
    m = _re.match(r'R,([\d.]+)X([\d.]+)', spec)
    if m:
        return 'rect', float(m.group(1)), float(m.group(2))
    m = _re.match(r'O,([\d.]+)X([\d.]+)', spec)
    if m:
        return 'oblong', float(m.group(1)), float(m.group(2))
    m = _re.match(r'P,([\d.]+)X([\d.]+)', spec)
    if m:
        return 'polygon', float(m.group(1)), int(m.group(2))
    return None, None

def _parse_excellon(content_str):
    import re as _re
    lines = content_str.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    commands = []
    apertures = {}
    unit_scale = 1.0
    fmt_x_int, fmt_x_dec = 3, 4
    fmt_y_int, fmt_y_dec = 3, 4
    current_tool = None
    in_header = False
    current_x, current_y = 0.0, 0.0

    for line in lines:
        line = line.strip()
        if not line:
            continue
        if line == 'M48':
            in_header = True
            continue
        if line.startswith('%') and in_header:
            in_header = False
            continue
        if in_header:
            if 'INCH' in line.upper():
                unit_scale = 25.4
                continue
            if 'METRIC' in line.upper():
                unit_scale = 1.0
                continue
            if 'FILE_FORMAT' in line:
                m = _re.search(r'FILE_FORMAT[=:](\d+):(\d+)', line)
                if m:
                    fmt_x_int = int(m.group(1))
                    fmt_x_dec = int(m.group(2))
                    fmt_y_int = int(m.group(1))
                    fmt_y_dec = int(m.group(2))
                continue
            m = _re.match(r'T(\d+).*C([0-9.]+)', line)
            if m:
                tool_num = int(m.group(1))
                diameter = float(m.group(2))
                apertures[tool_num] = {'diameter': diameter}
                continue
            continue
        if line.startswith('M') and line[1:].isdigit():
            continue
        if line.startswith('G'):
            continue
        m = _re.match(r'T(\d+)\s*$', line)
        if m:
            current_tool = int(m.group(1))
            continue
        m = _re.match(r'T(\d+)', line)
        if m:
            current_tool = int(m.group(1))
        if current_tool is None:
            continue
        xm = _re.search(r'X(-?\d+)', line)
        ym = _re.search(r'Y(-?\d+)', line)
        if xm or ym:
            if xm:
                raw = xm.group(1).zfill(fmt_x_int + fmt_x_dec)
                current_x = int(raw) / (10 ** fmt_x_dec) * unit_scale
            if ym:
                raw = ym.group(1).zfill(fmt_y_int + fmt_y_dec)
                current_y = int(raw) / (10 ** fmt_y_dec) * unit_scale
            commands.append(('flash', (current_x, current_y), current_tool, 'dark'))
    return commands, apertures, unit_scale

def _parse_gerber(content_str):
    import re as _re
    lines = content_str.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    fmt_x_int, fmt_x_dec = 6, 3
    fmt_y_int, fmt_y_dec = 6, 3
    unit_scale = 1.0
    apertures = {}
    commands = []
    current_x = 0.0
    current_y = 0.0
    current_d = None
    current_aperture = None
    in_region = False
    region_points = []
    polarity = "dark"

    for line in lines:
        line = line.strip()
        if not line or line.startswith('G04') or line.startswith('M02'):
            continue
        m = _re.match(r'%FS.*X(\d)(\d)Y(\d)(\d)\*%', line)
        if m:
            fmt_x_int = int(m.group(1))
            fmt_x_dec = int(m.group(2))
            fmt_y_int = int(m.group(3))
            fmt_y_dec = int(m.group(4))
            continue
        if '%MOMM*%' in line or 'G71*' in line:
            unit_scale = 1.0
            continue
        if '%MOIN*%' in line or 'G70*' in line:
            unit_scale = 25.4
            continue
        m = _re.match(r'%ADD(\d+)([^%]*)\*%', line)
        if m:
            apertures[int(m.group(1))] = m.group(2).strip()
            continue
        if '%LPC*%' in line:
            polarity = "clear"
            continue
        if '%LPD*%' in line:
            polarity = "dark"
            continue
        if line == 'G36*':
            in_region = True
            region_points = []
            continue
        if line == 'G37*':
            if region_points:
                commands.append(('region', list(region_points), polarity))
            in_region = False
            region_points = []
            continue
        m = _re.match(r'D(\d+)\*?$', line)
        if m:
            d = int(m.group(1))
            if d >= 10:
                current_aperture = d
            elif d == 1:
                current_d = 1
                if not in_region and current_aperture:
                    commands.append(('draw', (current_x, current_y), (current_x, current_y), current_aperture, polarity))
            elif d == 2:
                current_d = 2
            elif d == 3:
                current_d = 3
                if not in_region and current_aperture:
                    commands.append(('flash', (current_x, current_y), current_aperture, polarity))
            continue
        def _pc(tok):
            x, y = current_x, current_y
            xm = _re.search(r'X(-?\d+)', tok)
            ym = _re.search(r'Y(-?\d+)', tok)
            if xm:
                raw = xm.group(1).zfill(fmt_x_int + fmt_x_dec)
                x = int(raw) / (10 ** fmt_x_dec) * unit_scale
            if ym:
                raw = ym.group(1).zfill(fmt_y_int + fmt_y_dec)
                y = int(raw) / (10 ** fmt_y_dec) * unit_scale
            return x, y
        m = _re.match(r'(X-?\d+)?(Y-?\d+)?(D(\d+))?\*?$', line)
        if m and (m.group(1) or m.group(2) or m.group(3)):
            x, y = _pc(line)
            dm = _re.search(r'D(\d+)', line)
            if dm:
                d = int(dm.group(1))
                if d >= 10:
                    current_aperture = d
                elif d == 1:
                    current_d = 1
                elif d == 2:
                    current_d = 2
                elif d == 3:
                    current_d = 3
            if in_region:
                region_points.append((x, y))
            elif current_d == 3 and current_aperture:
                commands.append(('flash', (x, y), current_aperture, polarity))
            elif current_d == 1 and current_aperture:
                commands.append(('draw', (current_x, current_y), (x, y), current_aperture, polarity))
            current_x = x
            current_y = y
            continue
        if line in ('G01*', 'G1*', 'G02*', 'G2*', 'G03*', 'G3*'):
            continue

    return commands, apertures, unit_scale

def _render_gerber_commands(commands, apertures, unit_scale, dpmm=30, color=(40, 143, 40), shared_bounds=None):
    import re as _re, math
    from PIL import Image, ImageDraw
    import numpy as _np
    if not commands:
        return None
    all_x, all_y = [], []
    for cmd in commands:
        if cmd[0] == 'region':
            for x, y in cmd[1]:
                all_x.append(x); all_y.append(y)
        elif cmd[0] == 'flash':
            all_x.append(cmd[1][0]); all_y.append(cmd[1][1])
        elif cmd[0] == 'draw':
            all_x.extend([cmd[1][0], cmd[2][0]]); all_y.extend([cmd[1][1], cmd[2][1]])
    if not all_x:
        return None
    margin = 2.0
    if shared_bounds:
        min_x, min_y, max_x, max_y = shared_bounds
    else:
        min_x, min_y = min(all_x) - margin, min(all_y) - margin
        max_x, max_y = max(all_x) + margin, max(all_y) + margin
    width_mm, height_mm = max_x - min_x, max_y - min_y
    w = max(int(width_mm * dpmm), 1)
    h = max(int(height_mm * dpmm), 1)
    if w > 6000 or h > 6000:
        sc = 6000 / max(w, h)
        dpmm *= sc
        w, h = int(width_mm * dpmm), int(height_mm * dpmm)
    img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    fill_color = color + (255,)
    def _tp(x, y):
        return (int((x - min_x) * dpmm), int((max_y - y) * dpmm))
    def _mm(val):
        return val * unit_scale * dpmm
    dark_cmds = [c for c in commands if c[-1] == "dark"]
    clear_cmds = [c for c in commands if c[-1] == "clear"]
    for cmd in dark_cmds:
        if cmd[0] == 'region' and len(cmd[1]) >= 3:
            draw.polygon([_tp(x, y) for x, y in cmd[1]], fill=fill_color)
        elif cmd[0] == 'flash':
            apt = apertures.get(cmd[2])
            if not apt: continue
            px, py = _tp(*cmd[1])
            if isinstance(apt, dict):
                r = apt['diameter'] * unit_scale * dpmm / 2
                draw.ellipse([px - r, py - r, px + r, py + r], fill=fill_color)
            else:
                sh = _parse_aperture_shape(apt)
                if sh and sh[0] == 'circle':
                    r = _mm(sh[1]) / 2
                    draw.ellipse([px - r, py - r, px + r, py + r], fill=fill_color)
                elif sh and sh[0] == 'rect':
                    rw, rh = _mm(sh[1]) / 2, _mm(sh[2]) / 2
                    draw.rectangle([px - rw, py - rh, px + rw, py + rh], fill=fill_color)
                elif sh and sh[0] == 'oblong':
                    rw, rh = _mm(sh[1]) / 2, _mm(sh[2]) / 2
                    draw.ellipse([px - rw, py - rh, px + rw, py + rh], fill=fill_color)
                elif sh and sh[0] == 'polygon':
                    r = _mm(sh[1]) / 2
                    pts = [(px + r * math.cos(2 * math.pi * i / sh[2] - math.pi / 2),
                             py + r * math.sin(2 * math.pi * i / sh[2] - math.pi / 2)) for i in range(sh[2])]
                    draw.polygon(pts, fill=fill_color)
        elif cmd[0] == 'draw':
            apt = apertures.get(cmd[3])
            if not apt: continue
            sh = _parse_aperture_shape(apt)
            px1, py1 = _tp(*cmd[1])
            px2, py2 = _tp(*cmd[2])
            lw = max(int(_mm(sh[1])), 1) if sh and sh[0] in ('circle', 'rect') else 1
            draw.line([(px1, py1), (px2, py2)], fill=fill_color, width=lw)
    if clear_cmds:
        img_arr = _np.array(img)
        mask_img = Image.new('L', (w, h), 0)
        mask_draw = ImageDraw.Draw(mask_img)
        for cmd in clear_cmds:
            if cmd[0] == 'region' and len(cmd[1]) >= 3:
                mask_draw.polygon([_tp(x, y) for x, y in cmd[1]], fill=255)
            elif cmd[0] == 'flash':
                apt = apertures.get(cmd[2])
                if not apt: continue
                px, py = _tp(*cmd[1])
                if isinstance(apt, dict):
                    r = apt['diameter'] * unit_scale * dpmm / 2
                    mask_draw.ellipse([px - r, py - r, px + r, py + r], fill=255)
                else:
                    sh = _parse_aperture_shape(apt)
                    if sh and sh[0] == 'circle':
                        r = _mm(sh[1]) / 2
                        mask_draw.ellipse([px - r, py - r, px + r, py + r], fill=255)
                    elif sh and sh[0] == 'rect':
                        rw, rh = _mm(sh[1]) / 2, _mm(sh[2]) / 2
                        mask_draw.rectangle([px - rw, py - rh, px + rw, py + rh], fill=255)
                    elif sh and sh[0] == 'oblong':
                        rw, rh = _mm(sh[1]) / 2, _mm(sh[2]) / 2
                        mask_draw.ellipse([px - rw, py - rh, px + rw, py + rh], fill=255)
                    elif sh and sh[0] == 'polygon':
                        r = _mm(sh[1]) / 2
                        pts = [(px + r * math.cos(2 * math.pi * i / sh[2] - math.pi / 2),
                                 py + r * math.sin(2 * math.pi * i / sh[2] - math.pi / 2)) for i in range(sh[2])]
                        mask_draw.polygon(pts, fill=255)
            elif cmd[0] == 'draw':
                apt = apertures.get(cmd[3])
                if not apt: continue
                sh = _parse_aperture_shape(apt)
                px1, py1 = _tp(*cmd[1])
                px2, py2 = _tp(*cmd[2])
                lw = max(int(_mm(sh[1])), 1) if sh and sh[0] in ('circle', 'rect') else 1
                mask_draw.line([(px1, py1), (px2, py2)], fill=255, width=lw)
        mask_arr = _np.array(mask_img) > 128
        img_arr[mask_arr, 3] = 0
        img = Image.fromarray(img_arr)
    return img

def _render_gerber_custom(content_str, dpmm=30, color=(40, 143, 40), shared_bounds=None):
    commands, apertures, unit_scale = _parse_gerber(content_str)
    return _render_gerber_commands(commands, apertures, unit_scale, dpmm=dpmm, color=color, shared_bounds=shared_bounds)

# Distinct colors for every PCB layer so no layer renders gray in preview.
_PCB_LAYER_COLORS: dict[int, str] = {
    # Copper
    1: "#E53935",  # Top
    2: "#8E24AA", 3: "#3949AB", 4: "#00897B", 5: "#C0CA33",
    6: "#F4511E", 7: "#5E35B1", 8: "#00ACC1", 9: "#7CB342", 10: "#FB8C00",
    11: "#6A1B9A", 12: "#1E88E5", 13: "#43A047", 14: "#D81B60", 15: "#00B8D4",
    16: "#827717", 17: "#D50000", 18: "#6200EA", 19: "#00897B", 20: "#F57F17",
    21: "#4A148C", 22: "#1565C0", 23: "#2E7D32", 24: "#C62828", 25: "#006064",
    26: "#AD1457", 27: "#283593", 28: "#558B2F", 29: "#EF6C00", 30: "#4527A0",
    31: "#00838F",
    32: "#1E88E5",  # Bottom
    # Overlay
    33: "#FDD835",  # Top Overlay
    34: "#FFB300",  # Bottom Overlay
    # Paste
    35: "#FF80AB",  # Top Paste
    36: "#F06292",  # Bottom Paste
    # Solder mask
    37: "#7E57C2",  # Top Solder
    38: "#AB47BC",  # Bottom Solder
    # Internal planes
    39: "#26A69A", 40: "#9CCC65", 41: "#FF7043", 42: "#42A5F5",
    43: "#AB47BC", 44: "#66BB6A", 45: "#FFA726", 46: "#29B6F6",
    47: "#EF5350", 48: "#8D6E63", 49: "#26C6DA", 50: "#D4E157",
    51: "#EC407A", 52: "#5C6BC0", 53: "#FFCA28", 54: "#A1887F",
    # Drills / keepout / mechanical
    55: "#90A4AE",  # Drill Guide
    56: "#FF00FF",  # Keepout
    57: "#FF6F00", 58: "#0277BD", 59: "#8D6E63", 60: "#7CB342",
    61: "#C2185B", 62: "#0288D1", 63: "#F9A825", 64: "#6D4C41",
    65: "#00ACC1", 66: "#D81B60", 67: "#9E9D24", 68: "#3949AB",
    69: "#E53935", 70: "#00838F", 71: "#AD1457", 72: "#2E7D32",
    73: "#B0BEC5",  # Drill Drawing
    74: "#CFD8DC",  # Multi Layer
}


def _render_pcb_doc_svg(path: str):
    """Render a .PcbDoc to SVG, giving every layer a distinct color."""
    from altium_monkey import AltiumPcbDoc
    from altium_monkey.altium_record_types import PcbLayer
    from altium_monkey.altium_pcb_svg_renderer import PcbSvgRenderOptions

    doc = AltiumPcbDoc.from_file(path)
    layer_colors = {PcbLayer(k): v for k, v in _PCB_LAYER_COLORS.items()}
    options = PcbSvgRenderOptions(layer_colors=layer_colors)
    return doc.to_svg(options=options)


@router.get("/preview-doc/{doc_id}")
async def preview_doc(doc_id: str):
    path, f = _find_doc_path(doc_id)
    if not path:
        raise HTTPException(status_code=404, detail="File not found")
    ext = os.path.splitext(f)[1].lower()
    try:
        if ext in GERBER_EXTS:
            if ext == ".zip":
                    import zipfile
                    from PIL import Image
                    gerber_data = []
                    drill_data = []
                    with zipfile.ZipFile(path, "r") as zf:
                        for zi in zf.infolist():
                            zi_ext = os.path.splitext(zi.filename)[1].lower()
                            if zi_ext in DRILL_EXTS:
                                drill_data.append((zi.filename, zf.read(zi.filename)))
                            elif zi_ext in GERBER_EXTS and zi_ext != ".zip":
                                gerber_data.append((zi.filename, zf.read(zi.filename)))
                    GERBER_LAYER_MAP = {
                        "gtl": ("TOP", (200, 48, 48)),
                        "gbl": ("BOTTOM", (48, 48, 200)),
                        "gto": ("TOPOVERLAY", (240, 220, 0)),
                        "gbo": ("BOTTOMOVERLAY", (200, 180, 0)),
                        "gts": ("TOPSOLDER", (0, 120, 0)),
                        "gbs": ("BOTTOMSOLDER", (0, 100, 0)),
                        "gtp": ("TOPPASTE", (160, 160, 160)),
                        "gbp": ("BOTTOMPASTE", (160, 160, 160)),
                        "gko": ("OUTLINE", (200, 200, 200)),
                        "g2l": ("INNER1", (200, 128, 0)),
                        "g3l": ("INNER2", (0, 160, 160)),
                        "gbr": ("TOP", (200, 48, 48)),
                    }
                    for i in range(1, 17):
                        GERBER_LAYER_MAP[f"gm{i}"] = (f"MECHANICAL{i}", (128, 128, 128))
                    margin = 2.0
                    parsed_layers = []
                    for gname, gcontent in gerber_data:
                        try:
                            content_str = gcontent.decode("utf-8", errors="replace")
                            ext_lower = gname.rsplit(".", 1)[-1].lower() if "." in gname else ""
                            layer_name, color = GERBER_LAYER_MAP.get(ext_lower, (ext_lower.upper(), (200, 48, 48)))
                            commands, apertures, unit_scale = _parse_gerber(content_str)
                            if not commands:
                                continue
                            parsed_layers.append((gname, layer_name, commands, apertures, unit_scale, color))
                        except Exception as ex:
                            print(f"[GERBER] {gname}: {ex}", flush=True)
                            continue
                    for dname, dcontent in drill_data:
                        try:
                            content_str = dcontent.decode("utf-8", errors="replace")
                            commands, apertures, unit_scale = _parse_excellon(content_str)
                            if not commands:
                                continue
                            parsed_layers.append((dname, "DRILLS", commands, apertures, unit_scale, (200, 200, 200)))
                        except Exception as ex:
                            print(f"[DRILL] {dname}: {ex}", flush=True)
                            continue
                    if not parsed_layers:
                        raise HTTPException(status_code=500, detail="Failed to render any Gerber file from ZIP")
                    global_all_x, global_all_y = [], []
                    for _, _, commands, _, _, _ in parsed_layers:
                        for cmd in commands:
                            if cmd[0] == 'region':
                                for x, y in cmd[1]:
                                    global_all_x.append(x); global_all_y.append(y)
                            elif cmd[0] == 'flash':
                                global_all_x.append(cmd[1][0]); global_all_y.append(cmd[1][1])
                            elif cmd[0] == 'draw':
                                global_all_x.extend([cmd[1][0], cmd[2][0]]); global_all_y.extend([cmd[1][1], cmd[2][1]])
                    shared_bounds = (min(global_all_x) - margin, min(global_all_y) - margin,
                                     max(global_all_x) + margin, max(global_all_y) + margin)
                    DPMM = 30
                    svg_w = max(int((shared_bounds[2] - shared_bounds[0]) * DPMM), 1)
                    svg_h = max(int((shared_bounds[3] - shared_bounds[1]) * DPMM), 1)
                    import base64
                    layer_groups = []
                    for gname, layer_name, commands, apertures, unit_scale, color in parsed_layers:
                        try:
                            img = _render_gerber_commands(commands, apertures, unit_scale, dpmm=DPMM, color=color, shared_bounds=shared_bounds)
                            if img:
                                buf = io.BytesIO()
                                img.save(buf, format="PNG")
                                b64 = base64.b64encode(buf.getvalue()).decode()
                                layer_groups.append((layer_name, b64, svg_w, svg_h))
                        except Exception as ex:
                            print(f"[RENDER] {gname}: {ex}", flush=True)
                            continue
                    if not layer_groups:
                        raise HTTPException(status_code=500, detail="Failed to render any Gerber file from ZIP")
                    bg = f'<rect width="{svg_w}" height="{svg_h}" fill="#1a1a2e"/>'
                    svg_layers = "".join(f'<g data-layer-name="{ln}"><image href="data:image/png;base64,{b64}" width="{w}" height="{h}"/></g>' for ln, b64, w, h in layer_groups)
                    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 {svg_w} {svg_h}" preserveAspectRatio="xMidYMid meet">{bg}{svg_layers}</svg>'
                    return Response(content=svg, media_type="image/svg+xml")
            with open(path, "rb") as fh:
                raw = fh.read()
            try:
                content_str = raw.decode("utf-8", errors="replace")
            except Exception:
                content_str = raw.decode("latin-1")
            ext_lower = ext.lstrip(".")
            color = {
                "gbl": (48, 48, 224), "gtl": (224, 48, 48),
                "gbo": (240, 160, 0), "gto": (160, 160, 0),
                "gm1": (128, 128, 128), "gko": (128, 128, 128),
            }.get(ext_lower, (200, 48, 48))
            img = _render_gerber_custom(content_str, dpmm=30, color=color)
            if img is None:
                raise HTTPException(status_code=500, detail="Failed to render Gerber file")
            import base64
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            b64 = base64.b64encode(buf.getvalue()).decode()
            svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 {img.width} {img.height}" preserveAspectRatio="xMidYMid meet"><image href="data:image/png;base64,{b64}" width="100%" height="100%"/></svg>'
            return Response(content=svg, media_type="image/svg+xml")
        if ext == ".schdoc":
            from altium_monkey import AltiumSchDoc
            doc = AltiumSchDoc(path)
            svg = doc.to_svg()
        elif ext == ".pcbdoc":
            svg = _render_pcb_doc_svg(path)
            if '<g id="scene">' in svg and '</g>' in svg:
                start = svg.index('<g id="scene">') + len('<g id="scene">')
                end = svg.index('</g>', start)
                inner = svg[start:end].strip()
                if not inner:
                    svg = None
        else:
            raise HTTPException(status_code=400, detail="Unsupported file type")
        if svg is None:
            return Response(content='{"preview_unavailable": true, "message": "Preview not available for this PCB file. Download and open in Altium Designer."}',
                            media_type="application/json")
        return Response(content=svg, media_type="image/svg+xml")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to render: {str(e)}")


@router.delete("/delete-doc/{doc_id}")
async def delete_doc(doc_id: str):
    path, _ = _find_doc_path(doc_id)
    if path:
        os.remove(path)
        manifest = _load_manifest()
        manifest.pop(doc_id, None)
        _save_manifest(manifest)
        return {"status": "deleted"}
    raise HTTPException(status_code=404, detail="File not found")


@router.get("/list-docs")
async def list_docs():
    manifest = _load_manifest()
    files = []
    seen = set()
    known_names = set()
    for doc_id, info in manifest.items():
        stored = info.get("stored_name") or info.get("original_name", "")
        original = info.get("original_name", stored)
        known_names.add(stored)
        known_names.add(original)
        ext = os.path.splitext(stored)[1].lower()
        files.append({
            "id": doc_id,
            "stored_name": stored,
            "original_name": original,
            "download_url": f"/altium/download-doc/{doc_id}",
            "preview_url": f"/altium/preview-doc/{doc_id}",
            "type": info.get("type", "schematic" if ext == ".schdoc" else "pcb"),
        })
        seen.add(doc_id)
    # Legacy files stored under UUID names (not yet in manifest) — still list them
    for base in (DOC_UPLOAD_DIR, LEGACY_DOC_DIR):
        if not os.path.isdir(base):
            continue
        for f in sorted(os.listdir(base), reverse=True):
            if f.startswith(".") or f == "manifest.json":
                continue
            if f in known_names:
                continue
            doc_id = os.path.splitext(f)[0]
            if doc_id in seen:
                continue
            ext = os.path.splitext(f)[1].lower()
            files.append({
                "id": doc_id,
                "stored_name": f,
                "original_name": f,
                "download_url": f"/altium/download-doc/{doc_id}",
                "preview_url": f"/altium/preview-doc/{doc_id}",
                "type": "schematic" if ext == ".schdoc" else "pcb",
            })
    return files


@router.post("/merge-libs")
async def merge_libs(files: list[UploadFile] = File(...)):
    import tempfile
    from pathlib import Path
    from altium_monkey.altium_schlib import AltiumSchLib

    schlib_files = [f for f in files if f.filename and f.filename.lower().endswith(".schlib")]
    if len(schlib_files) < 2:
        raise HTTPException(status_code=400, detail="At least 2 .SchLib files are required")

    tmpdir = tempfile.mkdtemp()
    try:
        paths = []
        for sf in schlib_files:
            dest = os.path.join(tmpdir, sf.filename)
            with open(dest, "wb") as dst:
                shutil.copyfileobj(sf.file, dst)
            paths.append(Path(dest))

        out_path = Path(os.path.join(tmpdir, "merged.SchLib"))
        AltiumSchLib.merge(paths, out_path, handle_conflicts="rename", verbose=False)

        merged_name = "merged.SchLib"
        headers = {"X-Merged-Name": merged_name}
        with open(out_path, "rb") as f:
            data = f.read()
        return Response(content=data, media_type="application/octet-stream",
                        headers={"Content-Disposition": f'attachment; filename="{merged_name}"',
                                  **headers})
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Merge failed: {str(e)}")
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


class MergeProductLibsRequest(BaseModel):
    product_id: str
    od_mode: bool = False


DESIGNATOR_PREFIX: dict[str, str] = {
    "RESISTOR": "R?",
    "CAPACITOR": "C?",
    "LED": "LED?",
    "IC": "U?",
    "DIODE": "D?",
    "INDUCTOR": "L?",
    "TRANSISTOR": "Q?",
}


async def _extract_component_file_to(
    db: AsyncSession,
    component_id: str,
    file_name: str,
    doc_db_id: str,
    dest_dir: str,
) -> str | None:
    """Copy a component file to dest_dir.
    Returns the destination path or None if not found."""
    slug = await _get_component_slug(db, component_id)
    file_path = _resolve_path(doc_db_id, component_id, file_name, slug)
    if file_path and os.path.exists(file_path):
        dest = os.path.join(dest_dir, file_name)
        shutil.copy2(file_path, dest)
        return dest
    return None


@router.post("/merge-product-libs")
async def merge_product_libs(
    req: MergeProductLibsRequest,
    db: AsyncSession = Depends(get_db),
):
    """Fetch all components from the product's BOM(s), collect their .SchLib
    and .PcbLib files, merge each type into one file, and return an IntLib."""
    try:
        product_id = req.product_id

        # 1. Get product name
        prod_res = await db.execute(
            text("SELECT name FROM products WHERE id = CAST(:pid AS UUID)"),
            {"pid": product_id}
        )
        prod_row = prod_res.fetchone()
        if not prod_row:
            raise HTTPException(status_code=404, detail="Product not found")
        product_name = prod_row[0]
        safe_name = re.sub(r'[^\w\- ]', '', product_name).strip().replace(' ', '_') or "product"

        # 2. Get BOMs for product
        boms_res = await db.execute(
            text("SELECT id FROM boms WHERE product_id = CAST(:pid AS UUID)"),
            {"pid": product_id}
        )
        bom_ids = [str(r[0]) for r in boms_res.fetchall()]
        if not bom_ids:
            raise HTTPException(status_code=400, detail="No BOMs found for this product")

        # 3. Collect unique component_ids from all BOM items (non-DNM)
        component_ids: set[str] = set()
        for bom_id in bom_ids:
            items_res = await db.execute(
                text("""
                    SELECT DISTINCT component_id FROM bom_items
                    WHERE bom_id = CAST(:bid AS UUID)
                      AND component_id IS NOT NULL
                      AND is_dnm = FALSE
                """),
                {"bid": bom_id}
            )
            for row in items_res.fetchall():
                component_ids.add(str(row[0]))

        if not component_ids:
            raise HTTPException(status_code=400, detail="No non-DNM components found in product BOMs")

        # 4. Find .SchLib and .PcbLib files for each component
        schlib_files: list[tuple[str, str, str]] = []
        pcblib_files: list[tuple[str, str, str]] = []

        for cid in component_ids:
            docs_res = await db.execute(
                text("""
                    SELECT id, file_name FROM component_documents
                    WHERE component_id = CAST(:cid AS UUID)
                      AND (LOWER(file_name) LIKE '%.schlib' OR LOWER(file_name) LIKE '%.pcblib')
                """),
                {"cid": cid}
            )
            for row in docs_res.fetchall():
                doc_id = str(row[0])
                fname = row[1]
                if fname.lower().endswith(".schlib"):
                    schlib_files.append((cid, fname, doc_id))
                elif fname.lower().endswith(".pcblib"):
                    pcblib_files.append((cid, fname, doc_id))

        if not schlib_files and not pcblib_files:
            raise HTTPException(status_code=400, detail="No .SchLib or .PcbLib files found for product components")

        # 5. Look up component display names & type
        comp_details: dict[str, dict] = {}  # cid -> {display_code, id_name, package, type_name}
        for cid in component_ids:
            comp_res = await db.execute(
                text("""
                    SELECT c.display_code,
                           c.attributes->>'Identifier / Name' AS id_name,
                           c.attributes->>'Package' AS package,
                           ct.name AS type_name
                    FROM components c
                    LEFT JOIN component_types ct ON ct.id = c.type_id
                    WHERE c.id = CAST(:cid AS UUID)
                """),
                {"cid": cid}
            )
            row = comp_res.fetchone()
            if row:
                comp_details[cid] = {
                    "display_code": row[0] or "",
                    "id_name": row[1] or "",
                    "package": row[2] or "",
                    "type_name": row[3] or "",
                }

        # Build filename stem -> component_id mapping
        stem_to_cid: dict[str, str] = {}
        for cid, fname, _did in schlib_files:
            stem = os.path.splitext(fname)[0]
            stem_to_cid[stem] = cid
        for cid, fname, _did in pcblib_files:
            stem = os.path.splitext(fname)[0]
            stem_to_cid[stem] = stem_to_cid.get(stem) or cid

        # 6. Extract files to temp dirs and merge
        tmpdir = tempfile.mkdtemp()
        try:
            schlib_tmp = os.path.join(tmpdir, "schlib")
            pcblib_tmp = os.path.join(tmpdir, "pcblib")
            os.makedirs(schlib_tmp, exist_ok=True)
            os.makedirs(pcblib_tmp, exist_ok=True)

            extracted_schlibs: list[Path] = []
            for cid, fname, did in schlib_files:
                dest = await _extract_component_file_to(db, cid, fname, did, schlib_tmp)
                if dest:
                    extracted_schlibs.append(Path(dest))
                else:
                    logger.warning("Could not extract .schlib %s for component %s", fname, cid)

            extracted_pcblibs: list[Path] = []
            for cid, fname, did in pcblib_files:
                dest = await _extract_component_file_to(db, cid, fname, did, pcblib_tmp)
                if dest:
                    extracted_pcblibs.append(Path(dest))
                else:
                    logger.warning("Could not extract .pcblib %s for component %s", fname, cid)

            if not extracted_schlibs and not extracted_pcblibs:
                raise HTTPException(status_code=400, detail="Library files found in DB but none could be read from disk")

            # 6. Merge
            merged_schlib = os.path.join(tmpdir, f"{safe_name}.SchLib")
            merged_pcblib = os.path.join(tmpdir, f"{safe_name}.PcbLib")

            if extracted_schlibs:
                from altium_monkey.altium_schlib import AltiumSchLib
                AltiumSchLib.merge(extracted_schlibs, Path(merged_schlib),
                                   handle_conflicts="rename", verbose=False)

            if extracted_pcblibs:
                from altium_monkey.altium_pcblib import AltiumPcbLib
                combined = AltiumPcbLib.combine(extracted_pcblibs)
                combined.save(merged_pcblib)

            # 7. Sync symbols with footprints & collect component data
            all_comp_data: list[dict] = []
            if extracted_schlibs and os.path.exists(merged_schlib):
                schlib = AltiumSchLib(merged_schlib)
                for sym in schlib.symbols:
                    cid = stem_to_cid.get(sym.name, "")
                    details = comp_details.get(cid, {})
                    all_comp_data.append({
                        "name": sym.name,
                        "display_code": details.get("display_code", ""),
                        "id_name": details.get("id_name", ""),
                        "package": details.get("package", ""),
                    })
                if extracted_pcblibs:
                    pcblib = AltiumPcbLib.from_file(merged_pcblib)
                    fp_names = set(pcblib.footprint_names())
                    modified = False
                    for sym in schlib.symbols:
                        has_fp = any(
                            imp.model_type == "PCBLIB" and imp.model_name in fp_names
                            for imp in sym.implementations
                        )
                        if not has_fp and sym.name in fp_names:
                            sym.add_footprint(sym.name)
                            modified = True
                    if modified:
                        schlib.save(merged_schlib, sync_pin_text_data=True)
            elif extracted_pcblibs:
                for cid, details in comp_details.items():
                    all_comp_data.append({
                        "name": details.get("display_code", cid[:8]),
                        "display_code": details.get("display_code", ""),
                        "id_name": details.get("id_name", ""),
                        "package": details.get("package", ""),
                    })

            # 7b. OD mode: rename symbols to comma-separated ref des & strip metadata
            if req.od_mode and extracted_schlibs and os.path.exists(merged_schlib):

                # Query reference designators for each component
                ref_des_str: dict[str, str] = {}
                for cid in component_ids:
                    ref_res = await db.execute(
                        text("""
                            SELECT bi.reference_designators
                            FROM bom_items bi
                            WHERE bi.component_id = CAST(:cid AS UUID)
                        """),
                        {"cid": cid}
                    )
                    parts: list[str] = []
                    for row in ref_res.fetchall():
                        if row[0]:
                            parts.extend(d.strip() for d in row[0].split(",") if d.strip())
                    if parts:
                        ref_des_str[cid] = ",".join(sorted(parts))

                # Build a fresh SchLib to avoid OLE-copy issues with renamed symbols
                od_schlib = AltiumSchLib()
                od_schlib.font_manager = schlib.font_manager

                # Map OD symbol names back to component IDs
                od_name_to_cid: dict[str, str] = {}
                used_od_names: set[str] = set()

                for sym in schlib.symbols:
                    cid = stem_to_cid.get(sym.original_name, "") or stem_to_cid.get(sym.name, "")
                    details = comp_details.get(cid, {})
                    od_name = ref_des_str.get(cid) or details.get("display_code") or sym.name

                    if od_name in used_od_names:
                        suffix = 2
                        candidate = f"{od_name}_{suffix}"
                        while candidate in used_od_names:
                            suffix += 1
                            candidate = f"{od_name}_{suffix}"
                        od_name = candidate

                    used_od_names.add(od_name)
                    od_name_to_cid[od_name] = cid

                    # Strip parameters from source symbol
                    for p in list(sym.parameters):
                        sym.objects.remove(p)
                    sym.description = ""

                    # Copy symbol with new name (split() pattern)
                    new_sym = od_schlib.add_symbol(od_name, sym.description)
                    new_sym.part_count = sym.part_count
                    new_sym.component_record = sym.component_record
                    for obj in sym.objects:
                        new_sym.objects.append(obj)
                    new_sym._original_streams = dict(sym._original_streams)

                    # Copy embedded images referenced by this symbol
                    for img in sym.images:
                        fname = getattr(img, "filename", None)
                        if fname and fname in schlib.embedded_images:
                            od_schlib.embedded_images[fname] = schlib.embedded_images[fname]

                od_schlib.save(merged_schlib, sync_pin_text_data=True)

                # Rebuild all_comp_data
                all_comp_data = []
                for sym in od_schlib.symbols:
                    cid = od_name_to_cid.get(sym.name, "")
                    details = comp_details.get(cid, {})
                    all_comp_data.append({
                        "name": sym.name,
                        "display_code": details.get("display_code", ""),
                        "id_name": details.get("id_name", ""),
                        "package": details.get("package", ""),
                    })

                # Transform PcbLib footprints
                if extracted_pcblibs and os.path.exists(merged_pcblib):
                    from altium_monkey.altium_pcblib import AltiumPcbLib
                    pcblib = AltiumPcbLib.from_file(merged_pcblib)

                    used_fp_names: set[str] = set()
                    for fp in pcblib.footprints:
                        # Find which symbol implements this footprint
                        fp_cid = ""
                        for sym in schlib.symbols:
                            for imp in sym.implementations:
                                if imp.model_type == "PCBLIB" and imp.model_name == fp.name:
                                    fp_cid = stem_to_cid.get(sym.original_name, "") or stem_to_cid.get(sym.name, "")
                                    break
                            if fp_cid:
                                break

                        details = comp_details.get(fp_cid, {})
                        od_name = ref_des_str.get(fp_cid) or details.get("display_code") or fp.name

                        if od_name in used_fp_names:
                            suffix = 2
                            candidate = f"{od_name}_{suffix}"
                            while candidate in used_fp_names:
                                suffix += 1
                                candidate = f"{od_name}_{suffix}"
                            od_name = candidate

                        used_fp_names.add(od_name)
                        fp.name = od_name
                        fp._ole_storage_name = od_name
                        fp.parameters.clear()
                        fp.parameters["PATTERN"] = od_name
                        fp.footprint_primitive_parameters.clear()

                    pcblib.save(merged_pcblib)

            # 8. Create ZIP
            zip_path = os.path.join(tmpdir, f"{safe_name}_libraries.zip")
            import zipfile, base64, json
            with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
                if extracted_schlibs and os.path.exists(merged_schlib):
                    zf.write(merged_schlib, os.path.basename(merged_schlib))
                if extracted_pcblibs and os.path.exists(merged_pcblib):
                    zf.write(merged_pcblib, os.path.basename(merged_pcblib))

            zip_name = f"{safe_name}_libraries.zip"
            comp_data_b64 = base64.b64encode(json.dumps(all_comp_data, ensure_ascii=False).encode()).decode()
            headers = {
                "X-Product-Name": product_name,
                "X-Component-Count": str(len(all_comp_data)),
                "X-Component-Data": comp_data_b64,
            }

            with open(zip_path, "rb") as f:
                zip_bytes = f.read()
            return Response(content=zip_bytes, media_type="application/zip",
                            headers={"Content-Disposition": f'attachment; filename="{zip_name}"',
                                      **headers})
        except Exception as e:
            logger.exception("Merge failed inside try block")
            raise HTTPException(status_code=500, detail=f"Merge failed: {str(e)}")
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Unexpected error in merge-product-libs")
        raise HTTPException(status_code=500, detail=f"Unexpected error: {str(e)}")


@router.delete("/clear-docs")
async def clear_docs():
    for f in os.listdir(DOC_UPLOAD_DIR):
        if f.startswith(".") or f == "manifest.json":
            continue
        try:
            os.remove(os.path.join(DOC_UPLOAD_DIR, f))
        except OSError:
            pass
    manifest_path = os.path.join(DOC_UPLOAD_DIR, "manifest.json")
    if os.path.exists(manifest_path):
        try:
            os.remove(manifest_path)
        except OSError:
            pass
    return {"status": "cleared"}
