"""Explicit operator-source audit. Read-only stdlib OOXML inspection; no files,
network, hashes of personal values, raw values, or exception details are output.
Original cells and duplicate keys exist only in process memory. Normal tests
never invoke this helper or depend on the operator workbooks.
"""
import collections
import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

FILES = ("2026Record300_292.xlsx", "2026Record988_952.xlsx", "2024and2025_fromDOLE.xlsx")
ROOT = Path(__file__).resolve().parents[2]
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def norm(value):
    return " ".join(unicodedata.normalize("NFKC", value).split()).casefold()


def load(file):
    historical = file == FILES[2]
    private_records, sheet_reports, workbook_sheets = [], [], []
    with zipfile.ZipFile(Path("/home/vergelvillaranda/peso-private-imports") / file) as archive:
        def xml(name):
            return ET.fromstring(archive.read(name))
        shared = ["".join(t.text or "" for t in s.findall(".//x:t", NS)) for s in xml("xl/sharedStrings.xml").findall("x:si", NS)] if "xl/sharedStrings.xml" in archive.namelist() else []
        styles = xml("xl/styles.xml")
        formats = {f.get("numFmtId"): f.get("formatCode", "") for f in styles.findall("x:numFmts/x:numFmt", NS)}
        xf = [formats.get(s.get("numFmtId"), "") for s in styles.findall("x:cellXfs/x:xf", NS)]
        book = xml("xl/workbook.xml")
        date1904 = book.find("x:workbookPr", NS).get("date1904") in ("1", "true")
        relations = {r.get("Id"): r.get("Target") for r in xml("xl/_rels/workbook.xml.rels")}
        for sheet in book.findall("x:sheets/x:sheet", NS):
            name = sheet.get("name")
            target = relations[sheet.get(REL)]
            source = xml(target.lstrip("/") if target.startswith("/") else "xl/" + target)
            rows, expected_rows, excluded, review = [], [], [], []
            dates = collections.Counter()
            for row in source.findall("x:sheetData/x:row", NS):
                number = int(row.get("r"))
                raw_cells, cells = {}, {}
                for cell in row.findall("x:c", NS):
                    column = re.match(r"[A-Z]+", cell.get("r")).group()
                    kind = cell.get("t", "n")
                    raw = cell.findtext("x:v", "", NS)
                    value = shared[int(raw)] if kind == "s" else "".join(t.text or "" for t in cell.findall(".//x:t", NS)) if kind == "inlineStr" else raw
                    formula = cell.find("x:f", NS) is not None
                    raw_cells[column] = (value, kind, formula)
                    cells[column] = {"value": value if value.strip() and len(value) <= 2048 else "", "numeric": kind == "n", "formula": formula, "invalid": bool(value.strip()) and len(value) > 2048 or kind in ("e", "b"), "format": xf[int(cell.get("s", "0"))]}
                rows.append({"number": number, "cells": cells})
                values = {c: v[0].strip() for c, v in raw_cells.items()}
                populated = any(value.strip() or formula or kind in ("e", "b") for value, kind, formula in raw_cells.values())
                if not populated:
                    excluded.append({"sheet": name, "row": number, "reason": "Blank row"})
                    continue
                if number <= (1 if historical else 17):
                    excluded.append({"sheet": name, "row": number, "reason": "Header / template"})
                    continue
                # Independent source-structure criteria: year + name for historical;
                # a numbered template entry for 2026. Assert no unaccounted names.
                record = values.get("A") == name.strip() and bool(values.get("B") or values.get("D")) if historical else bool(re.fullmatch(r"\d+", values.get("A", "")))
                if not record:
                    assert not (values.get("C") and values.get("D")) or (norm(values["C"]) == "last name" and norm(values["D"]) == "first name")
                    summary = any(re.fullmatch(r"(?:grand\s+)?(?:sub\s*)?total(?:\s+amount)?\s*[:.]?", value, re.I) for value in values.values())
                    reason = "Total / subtotal" if summary else "Header / template"
                    excluded.append({"sheet": name, "row": number, "reason": reason})
                    continue
                expected_rows.append(number)
                date_column = "F" if historical else "M"
                value, kind, formula = raw_cells.get(date_column, ("", "missing", False))
                value = value.strip()
                dob, issue = None, None
                if not value:
                    category = "MISSING"
                elif kind == "e":
                    category, issue = "EXCEL_ERROR", "EXCEL_ERROR"
                elif kind == "n":
                    serial = float(value)
                    if serial == 60 and not date1904:
                        category, issue = "INVALID_SERIAL", "INVALID_SERIAL"
                    else:
                        base = datetime.datetime(1904, 1, 1) if date1904 else datetime.datetime(1899, 12, 31)
                        dob = (base + datetime.timedelta(days=int(serial) - (not date1904 and serial > 60))).date().isoformat()
                        category = "NUMERIC_SERIAL"
                else:
                    match = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", value)
                    if match:
                        first, second, year = map(int, match.groups())
                        if first > 12 and second <= 12:
                            day, month = first, second
                        elif second > 12 and first <= 12 or not historical:
                            month, day = first, second
                        else:
                            day, month = 0, 0
                        try:
                            dob = datetime.date(year, month, day).isoformat()
                            category, issue = "UNAMBIGUOUS_TEXT_DATE", "UNAMBIGUOUS_TEXT_DATE"
                        except ValueError:
                            category, issue = "AMBIGUOUS_OR_INVALID_DATE", "AMBIGUOUS_OR_INVALID_DATE"
                    else:
                        try:
                            dob = datetime.date.fromisoformat(value).isoformat()
                            category = "ISO_DATE"
                        except ValueError:
                            category, issue = "UNSUPPORTED_DATE_TEXT", "UNSUPPORTED_DATE_TEXT"
                dates[category] += 1
                if issue:
                    review.append({"row": number, "column": date_column, "issue": issue, "cellType": kind, "formula": formula})
                for column, (raw, cell_kind, cell_formula) in raw_cells.items():
                    problem = ("OVERSIZED_SOURCE_TEXT" if raw.strip() else "OVERSIZED_BLANK_PADDING") if len(raw) > 2048 else "EXCEL_ERROR" if cell_kind == "e" else "UNSUPPORTED_BOOLEAN" if cell_kind == "b" else "CONTROL_CHARACTER" if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", raw) else None
                    if problem:
                        review.append({"row": number, "column": column, "issue": problem, "cellType": cell_kind, "formula": cell_formula})
                names = [values.get(c, "") for c in (("B", "C", "D", "E") if historical else ("D", "E", "C", "F"))]
                private_records.append({"file": file, "sheet": name, "row": number, "category": "Applicants" if name == "DIDNT WORK" else "Beneficiaries", "name": norm(" ".join(names)), "dob": dob, "id": norm(values.get("B", "")) if not historical else "", "place": (norm(values.get("H", "")), norm(values.get("I", ""))), "raw": tuple(sorted((c, v, t, f) for c, (v, t, f) in raw_cells.items() if v or f))})
            sheet_reports.append({"sheet": name, "sourceRows": expected_rows, "excluded": excluded, "dates": dict(dates), "review": review, "xmlRows": len(rows)})
            workbook_sheets.append({"name": name, "rows": rows})
        # Test application parser separately; original cells never leave these two
        # local processes, and no raw errors/private values can reach stdout.
        env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG") if k in os.environ}
        parsed = subprocess.run(["node", "--import", "tsx", "tests/tupad-import/parser-check.ts", "--operator-source-audit"], cwd=ROOT, env=env, input=json.dumps({"file": file, "workbook": {"sheets": workbook_sheets, "date1904": date1904}}), text=True, capture_output=True, timeout=30)
        assert parsed.returncode == 0
        metadata = json.loads(parsed.stdout)
        for report in sheet_reports:
            records = [r for r in metadata["rows"] if r["sheet"] == report["sheet"]]
            assert report["sourceRows"] == [r["row"] for r in records]
            assert report["excluded"] == [r for r in metadata["excluded"] if r["sheet"] == report["sheet"]]
            assert len({r["row"] for r in records}) == len(records)
            report["counts"] = dict(collections.Counter(r["validation"] for r in records))
            report["issueCounts"] = dict(collections.Counter(issue for r in records for issue in r["issues"]))
            report["exclusionCounts"] = dict(collections.Counter(r["reason"] for r in report["excluded"]))
        assert metadata["workflowAlwaysUnset"] and metadata["historicalPayrollAlwaysNull"] and metadata["same2026SourceBatch"]
        return {"file": file, "sheets": sheet_reports, "parser": metadata}, private_records


def duplicate_scope(a, b):
    if (a["file"], a["sheet"]) == (b["file"], b["sheet"]):
        return "WITHIN_SHEET"
    if a["file"] == b["file"]:
        return "HISTORICAL_2024_VS_2025" if a["file"] == FILES[2] else "PAYROLL_VS_DIDNT_WORK"
    return "HISTORICAL_VS_2026" if FILES[2] in (a["file"], b["file"]) else "TWO_2026_BATCHES"


def audit():
    assert sys.argv[1:] in (["--operator-source-audit"], ["--operator-source-audit", "--summary"])
    books, records = [], []
    for file in FILES:
        book, private = load(file)
        books.append(book)
        records.extend(private)
    # Exact stored-cell payload comparisons, not hashes. Name/identifier equality
    # is a candidate only, never proof of identity or legitimate participation.
    exact, identities, names = collections.defaultdict(list), collections.defaultdict(list), collections.defaultdict(list)
    pairs, exact_pairs = set(), set()
    for i, row in enumerate(records):
        for j in exact[row["raw"]]:
            exact_pairs.add((j, i))
        exact[row["raw"]].append(i)
        if row["name"]:
            for j in names[row["name"]]:
                pairs.add((j, i))
            names[row["name"]].append(i)
        if row["id"]:
            for j in identities[row["id"]]:
                pairs.add((j, i))
            identities[row["id"]].append(i)
    duplicate_counts = {scope: collections.Counter() for scope in ("WITHIN_SHEET", "PAYROLL_VS_DIDNT_WORK", "TWO_2026_BATCHES", "HISTORICAL_2024_VS_2025", "HISTORICAL_VS_2026")}
    involved, conflicts, conflict_references = set(), set(), []
    for i, j in pairs | exact_pairs:
        a, b = records[i], records[j]
        counts = duplicate_counts[duplicate_scope(a, b)]
        counts["candidatePairs"] += 1
        counts["exactStoredRowPairs"] += (i, j) in exact_pairs
        same_name = a["name"] == b["name"]
        same_dob = a["dob"] is not None and a["dob"] == b["dob"]
        counts["matchingNameAndDobPairs"] += same_name and same_dob
        counts["uncertainPairs"] += not (same_name and same_dob)
        counts["differentGroupRepeatCandidates"] += (a["file"], a["sheet"]) != (b["file"], b["sheet"])
        if a["category"] != b["category"]:
            counts["crossClassificationPairs"] += 1
            conflicts.update((i, j))
            conflict_references.append([{k: row[k] for k in ("file", "sheet", "row", "category")} for row in (a, b)])
        involved.update((i, j))
    result = {"books": books, "sourceRecords": len(records), "uniqueSourceReferences": len({(r["file"], r["sheet"], r["row"]) for r in records}), "duplicates": {k: dict(v) for k, v in duplicate_counts.items()}, "candidateRows": len(involved), "crossClassificationRows": len(conflicts), "crossClassificationReferences": conflict_references, "confirmedLegitimateRepeats": "UNVERIFIED", "acceptedRows": 0, "sourceContentsDisclosed": False}
    if "--summary" in sys.argv:
        for book in books:
            book["parser"] = {k: v for k, v in book["parser"].items() if k not in ("rows", "excluded")}
            for sheet in book["sheets"]:
                sheet["sourceRecordCount"] = len(sheet.pop("sourceRows"))
                sheet.pop("excluded")
    print(json.dumps(result))


if __name__ == "__main__":
    try:
        audit()
    except Exception:
        print("SOURCE_AUDIT_FAILED: private details withheld.", file=sys.stderr)
        sys.exit(1)
