"""Metco incoming inspection report as PDF and Excel, same grid style as the master sheet."""

from __future__ import annotations

from app.services.incoming_formats import FORMATS
from app.services.master_report import GridCell, SheetGrid, render_pdf, render_xlsx

OBS = 5
ROWS_PER_SHEET = 16


def _mf(payload: dict) -> dict:
    return dict(payload.get("master_fields") or {})


def _lines(payload: dict, kind: str) -> list[dict]:
    spec = FORMATS[kind]
    saved = {}
    for row in payload.get("rows") or []:
        try:
            saved[int(row.get("balloon") or 0)] = row
        except (TypeError, ValueError):
            continue
    lines = []
    for i, item in enumerate(spec["rows"], start=1):
        src = saved.get(i) or {}
        # Drawing balloons share numbers with these rows. Use a saved row only when it is this format line.
        if str(src.get("reference") or "").strip() != item["parameter"]:
            src = {}
        measured = [str(v or "") for v in (src.get("measured") or [])]
        while len(measured) < OBS:
            measured.append("")
        lines.append(
            {
                **item,
                "sno": i,
                "observations": measured[:OBS],
                "remark": str(src.get("remarks") or ""),
                "specification": str(src.get("nominal") or item["specification"]),
                "tolerance": str(src.get("tol_high") or item["tolerance"]),
                "tool": str(src.get("instrument") or item["tool"]),
                "parameter": str(src.get("reference") or item["parameter"]),
            }
        )
    return lines


def _grid(payload: dict, kind: str, chunk: list[dict], sheet_no: int, sheet_count: int) -> SheetGrid:
    spec = FORMATS[kind]
    mf = _mf(payload)
    last = 4 + OBS + 1
    weights = [28, 120, 70, 48, 55] + [42] * OBS + [55]
    cells: list[GridCell] = []
    heights: list[float] = []

    def add(r, c0, c1, text, style, rowspan=1):
        cells.append(GridCell(r, c0, c1, text, style, rowspan))

    heights.append(22)
    add(0, 0, last - 1, f"{spec['company']}    {spec['title']}", "title")
    add(0, last, last, f"Sheet {sheet_no} of {sheet_count}", "cert")
    part_no = str(payload.get("part_number") or spec["part_number"])
    part_name = str(payload.get("part_name") or spec["part_name"])
    header = [
        ("Part / Drg No", part_no, "PO No.", mf.get("inc_po_no", "")),
        ("Rev No.", mf.get("inc_rev", ""), "GRN No.", mf.get("inc_grn_no", "")),
        ("Part Name", part_name, "Serial No.", mf.get("inc_serial") or str(payload.get("serial_number") or "")),
        ("Customer", mf.get("inc_customer") or str(payload.get("customer_name") or spec.get("customer") or ""), "Sample size", mf.get("inc_sample") or "100% checked by vendor"),
        ("Supplier", mf.get("inc_supplier") or str(payload.get("supplier_name") or ""), "Date", mf.get("inc_date") or str(payload.get("report_date") or "")),
        ("Format", spec["name"], "Measuring tool", "VC Vernier · MT Tape · BG Bevel · HT Height · TC Certificate"),
    ]
    r = 1
    for left_l, left_v, right_l, right_v in header:
        heights.append(16)
        add(r, 0, 1, left_l, "label")
        add(r, 2, 4, left_v, "value")
        add(r, 5, 6, right_l, "label")
        add(r, 7, last, right_v, "value")
        r += 1
    heights.append(28)
    heads = ["Sl", "Parameter", "Specification", "Tolerance", "Measuring Tool", *[str(i) for i in range(1, OBS + 1)], "Remark"]
    for c, text in enumerate(heads):
        add(r, c, c, text, "head")
    r += 1
    section = ""
    for line in chunk:
        if line["section"] != section:
            section = line["section"]
            heights.append(14)
            add(r, 0, last, section, "subtitle")
            r += 1
        heights.append(16)
        values = [
            str(line["sno"]),
            line["parameter"],
            line["specification"],
            line["tolerance"],
            line["tool"],
            *line["observations"],
            line["remark"],
        ]
        for c, text in enumerate(values):
            add(r, c, c, text, "data")
        r += 1
    heights.append(18)
    add(r, 0, last, f"Result: {mf.get('inc_result', '')}     ACCEPTED  /  REJECTED  /  ACCEPTED ON DEVIATION", "sign")
    r += 1
    heights.append(18)
    add(r, 0, 5, f"Prepared By: {mf.get('inc_prepared_by', '')}", "sign")
    add(r, 6, last, f"Approved By: {mf.get('inc_approved_by', '')}", "sign")
    return SheetGrid(col_weights=weights, row_heights=heights, cells=cells)


def _sheets(payload: dict, kind: str) -> list[SheetGrid]:
    lines = _lines(payload, kind)
    chunks = [lines[i : i + ROWS_PER_SHEET] for i in range(0, max(len(lines), 1), ROWS_PER_SHEET)] or [[]]
    return [_grid(payload, kind, chunk, n + 1, len(chunks)) for n, chunk in enumerate(chunks)]


def build_incoming_pdf(payload: dict, kind: str) -> bytes:
    return render_pdf(_sheets(payload, kind), landscape=True)


def build_incoming_xlsx(payload: dict, kind: str) -> bytes:
    return render_xlsx(_sheets(payload, kind), landscape=True)
