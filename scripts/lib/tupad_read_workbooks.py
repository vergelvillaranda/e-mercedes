"""Private pipe-only OOXML adapter for the Node operator dry run. No network,
file extraction/writes, raw error output, or terminal-readable personal data.
Validation/classification remains in the verified TypeScript TUPAD parser.
"""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import sys
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path("/home/vergelvillaranda/peso-private-imports")
FILES = ("2026Record300_292.xlsx", "2026Record988_952.xlsx", "2024and2025_fromDOLE.xlsx")
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def read(file):
    path = ROOT / file
    before = path.stat()
    if path.is_symlink() or not path.is_file() or before.st_size > 8 * 1024 * 1024 or before.st_uid != os.getuid() or before.st_mode & 0o077:
        raise ValueError()
    # Parse and fingerprint the same immutable in-memory byte snapshot. Never
    # extract it, retain a plaintext copy, or accept a concurrently changed file.
    original = path.read_bytes()
    with zipfile.ZipFile(io.BytesIO(original)) as archive:
        infos = archive.infolist()
        if len(infos) > 256 or sum(info.file_size for info in infos) > 32 * 1024 * 1024 or any(info.file_size > 12 * 1024 * 1024 or info.flag_bits & 1 or info.compress_type not in (0, 8) for info in infos):
            raise ValueError()
        names = [info.filename for info in infos]
        if len(set(names)) != len(names) or any(".." in name.split("/") or name.startswith("/") or re.search(r"vbaProject|embeddings/|externalLinks/", name, re.I) for name in names):
            raise ValueError()

        def xml(name):
            data = archive.read(name)
            if b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
                raise ValueError()
            return ET.fromstring(data)
        shared = ["".join(t.text or "" for t in s.findall(".//x:t", NS)) for s in xml("xl/sharedStrings.xml").findall("x:si", NS)] if "xl/sharedStrings.xml" in names else []
        styles = xml("xl/styles.xml") if "xl/styles.xml" in names else ET.Element("styles")
        formats = {f.get("numFmtId"): f.get("formatCode", "") for f in styles.findall("x:numFmts/x:numFmt", NS)}
        if any(len(code) > 256 for code in formats.values()):
            raise ValueError()
        xf = [formats.get(s.get("numFmtId"), "") for s in styles.findall("x:cellXfs/x:xf", NS)] or [""]
        relations = {r.get("Id"): r for r in xml("xl/_rels/workbook.xml.rels")}
        book = xml("xl/workbook.xml")
        sheets, cells_count = [], 0
        for sheet in book.findall("x:sheets/x:sheet", NS):
            relation = relations[sheet.get(REL)]
            if relation.get("TargetMode") == "External":
                raise ValueError()
            target = relation.get("Target")
            target = target.lstrip("/") if target.startswith("/") else "xl/" + target
            if not re.fullmatch(r"xl/worksheets/sheet\d+\.xml", target):
                raise ValueError()
            rows, last = [], 0
            for row in xml(target).findall("x:sheetData/x:row", NS):
                number = int(row.get("r"))
                if number <= last or number > 100000 or len(rows) >= 20000:
                    raise ValueError()
                last, cells = number, {}
                for cell in row.findall("x:c", NS):
                    cells_count += 1
                    if cells_count > 300000:
                        raise ValueError()
                    ref = cell.get("r", "")
                    column = re.fullmatch(r"([A-Z]{1,2})" + str(number), ref)
                    if not column or column[1] in cells:
                        raise ValueError()
                    kind, raw = cell.get("t", "n"), cell.findtext("x:v", "", NS)
                    value = shared[int(raw)] if kind == "s" else "".join(t.text or "" for t in cell.findall(".//x:t", NS)) if kind == "inlineStr" else raw
                    blank = not value.strip()
                    cells[column[1]] = {"value": "" if blank or len(value) > 2048 else value, "numeric": kind == "n", "formula": cell.find("x:f", NS) is not None, "invalid": (not blank and len(value) > 2048) or kind in ("e", "b"), "format": xf[int(cell.get("s", "0"))]}
                rows.append({"number": number, "cells": cells})
            sheets.append({"name": sheet.get("name"), "rows": rows})
        props = book.find("x:workbookPr", NS)
        after = path.stat()
        if (before.st_size, before.st_mtime_ns, before.st_ino) != (after.st_size, after.st_mtime_ns, after.st_ino):
            raise ValueError()
        return {"file": file, "fingerprint": hashlib.sha256(original).hexdigest(), "workbook": {"sheets": sheets, "date1904": props is not None and props.get("date1904") in ("1", "true")}}


if __name__ == "__main__":
    try:
        output_kind = os.fstat(1).st_mode
        if sys.argv[1:] != ["--private-pipe-only"] or not (stat.S_ISFIFO(output_kind) or stat.S_ISSOCK(output_kind)):
            raise ValueError()
        if ROOT.is_symlink() or ROOT.stat().st_uid != os.getuid() or ROOT.stat().st_mode & 0o077:
            raise ValueError()
        result = [read(file) for file in FILES]
        sys.stdout.write(json.dumps(result))
    except Exception:
        print("PRIVATE_WORKBOOK_READ_REFUSED: details withheld.", file=sys.stderr)
        sys.exit(1)
