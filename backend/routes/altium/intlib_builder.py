import struct
from pathlib import Path

from altium_monkey import AltiumOleWriter
from altium_monkey.altium_pcblib import AltiumPcbLib
from altium_monkey.altium_schlib import AltiumSchLib
# ======================================================================
#  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
#  Embedded Management Tool. All rights reserved.
# ======================================================================
_EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL'



def _make_altium_string(text: str) -> bytes:
    """Encode a string in Altium's binary metadata format."""
    if not text:
        return struct.pack("<I", 0)
    text_bytes = text.encode("utf-8")
    text_length = len(text_bytes)
    payload = bytes([text_length]) + text_bytes
    byte_count = len(payload)
    return struct.pack("<I", byte_count) + payload


def _make_libcrossref(components: list) -> bytes:
    """Build the LibCrossRef.Txt binary metadata.

    components: list of (name, virtual_path, description, source_path, models)
    models:     list of (model_name, model_type, virtual_path, source_path)
    """
    buf = struct.pack("<I", len(components))
    for name, vpath, desc, src_path, models in components:
        buf += _make_altium_string(name)
        buf += _make_altium_string(vpath)
        buf += struct.pack("<I", 0)
        buf += _make_altium_string(desc)
        buf += _make_altium_string(src_path)
        buf += struct.pack("<I", len(models))
        for mn, mt, mv, ms in models:
            buf += _make_altium_string(mn)
            buf += _make_altium_string(mt)
            if mv or ms:
                buf += struct.pack("<I", 1)
                buf += _make_altium_string(mv)
                buf += _make_altium_string(ms)
            else:
                buf += struct.pack("<I", 0)
    return buf


def build_intlib(
    output_path: str | Path,
    *,
    schlib_path: str | Path | None = None,
    pcblib_path: str | Path | None = None,
    symbol_footprint_map: dict[str, str] | None = None,
) -> None:
    """Build an Altium IntLib from merged SchLib and/or PcbLib files.

    When both libraries are provided each symbol is linked to its footprint
    model in the PcbLib.  Links are established from (in order of priority):
      1. Existing footprint implementations already on the symbol.
      2. A caller-supplied *symbol_footprint_map* (symbol_name -> footprint_name).
      3. A footprint with the same name as the symbol (fallback).

    Args:
        output_path:  Desired output .IntLib path.
        schlib_path:  Path to a merged .SchLib file (optional).
        pcblib_path:  Path to a merged .PcbLib file (optional).
        symbol_footprint_map: Optional explicit mapping of symbol names to footprint names.
    """
    output_path = Path(output_path)
    writer = AltiumOleWriter()

    schlib_stream: str | None = None
    pcblib_stream: str | None = None
    footprint_names: set[str] = set()

    if schlib_path:
        schlib_path = Path(schlib_path)
        schlib_data = schlib_path.read_bytes()
        schlib_stream = f"Source\\SchLib\\{schlib_path.name}"
        writer.add_stream(f"Source/SchLib/{schlib_path.name}", schlib_data)

    if pcblib_path:
        pcblib_path = Path(pcblib_path)
        pcblib_data = pcblib_path.read_bytes()
        pcblib_stream = f"Source\\PCBLib\\{pcblib_path.name}"
        writer.add_stream(f"Source/PCBLib/{pcblib_path.name}", pcblib_data)
        pcblib = AltiumPcbLib.from_file(str(pcblib_path))
        footprint_names = set(pcblib.footprint_names())

    components = []
    if schlib_path:
        schlib = AltiumSchLib(schlib_path)
        for sym in schlib.symbols:
            models = []

            # 1. Existing footprint implementations from the symbol
            if pcblib_stream:
                for imp in sym.implementations:
                    if imp.model_type == "PCBLIB" and imp.model_name in footprint_names:
                        models.append((
                            imp.model_name,
                            "PCBLIB",
                            pcblib_stream,
                            pcblib_stream,
                        ))

            # 2. Explicit map
            if not models and symbol_footprint_map and pcblib_stream:
                fname = symbol_footprint_map.get(sym.name)
                if fname and fname in footprint_names:
                    models.append((fname, "PCBLIB", pcblib_stream, pcblib_stream))

            # 3. Same-name fallback
            if not models and pcblib_stream and sym.name in footprint_names:
                models.append((sym.name, "PCBLIB", pcblib_stream, pcblib_stream))

            components.append((
                sym.name,
                schlib_stream or "",
                sym.description,
                schlib_stream or "",
                models,
            ))

    writer.add_stream("LibCrossRef.Txt", _make_libcrossref(components))
    writer.add_stream("Version.Txt", b"Version=1.0\r\n")
    writer.write(output_path)

    # Patch the CLSID in the OLE header — AltiumOleWriter._build_header
    # explicitly leaves it zeroed out, but Altium expects its own CLSID.
    from altium_monkey import ALTIUM_CLSID_BYTES
    data = bytearray(output_path.read_bytes())
    data[0x08:0x18] = ALTIUM_CLSID_BYTES
    output_path.write_bytes(data)
