"""Metco India incoming inspection sheets. Printed lines are the format; pen readings are filled later."""

from __future__ import annotations


def _row(section: str, parameter: str, specification: str = "", tolerance: str = "", tool: str = "") -> dict:
    return {
        "section": section,
        "parameter": parameter,
        "specification": specification,
        "tolerance": tolerance,
        "tool": tool,
    }


def _dims(start: int, specs: list[tuple[str, str, str]]) -> list[dict]:
    rows = []
    for offset, (spec, tol, tool) in enumerate(specs):
        rows.append(_row("Item Dimensions", f"{start + offset}  Dimension", spec, tol, tool))
    return rows


FORMATS: dict[str, dict] = {
    "inc935738": {
        "name": "935738 SUPPORT DOCK",
        "title": "INCOMING INSPECTION REPORT",
        "company": "Metco India Pvt. Ltd. Alwar",
        "part_number": "935738",
        "part_name": "SUPPORT DOCK",
        "customer": "Metco India Pvt Ltd",
        "rows": [
            _row("1. Visual Appearance", "A  Surface Finish", "As per reference sample / no dents, scratches"),
            _row("1. Visual Appearance", "B  Welding Quality", "No crack, porosity, undercut"),
            _row("1. Visual Appearance", "C  Weld dimensions", "As per drawing"),
            _row("1. Visual Appearance", "D  Workmanship", "Free from sharp edges"),
            _row("1. Visual Appearance", "E  Lubrication, Thread and cavity", "As required"),
            _row("1. Visual Appearance", "F  Colour Appearance, Finishing, Dye Coating", "As per drawing"),
            _row("1. Visual Appearance", "G  Rust Prevention", "Anti rust oil applied"),
            *_dims(1, [
                ("751", "±3", "MT"), ("268", "±2", "VC"), ("303", "±2", "MT"), ("274", "±1", "VC"),
                ("258", "±1", "VC"), ("40", "±2", "MT"), ("42", "±2", "MT"), ("42", "±2", "MT"),
                ("42", "±2", "MT"), ("40", "±2", "MT"), ("38", "±1", "VC"), ("719", "±3", "MT"),
                ("880", "±0.30", "VC"), ("156", "±2", "MT"), ("144", "±2", "MT"), ("151", "±1", "VC"),
                ("151", "±1", "VC"), ("151", "±1", "VC"), ("69", "±1", "MT"), ("2", "±1", "VC"),
                ("13", "±1", "VC"),
            ]),
            *_dims(22, [
                ("305", "±2", "MT"), ("264", "±2", "MT"), ("80", "±2", "VC"), ("52", "±2", "VC"),
                ("4", "±1", "VC"), ("32", "±1", "MT"), ("78", "±2", "MT"), ("161", "±2", "MT"),
                ("29", "±2", "MT"), ("253", "±2", "MT"), ("109", "±2", "MT"), ("80", "±2", "MT"),
                ("66", "±2", "MT"), ("121", "±2", "MT"), ("309", "±2", "MT"), ("428", "±2", "MT"),
                ("638", "±3", "MT"), ("1318", "±4", "MT"), ("129", "±2", "MT"), ("1092", "±4", "MT"),
                ("2", "±1", "MT"), ("35", "±2", "MT"), ("48", "±1", "VC"), ("50", "±2", "MT"),
                ("6", "±1", "VC"), ("6", "±1", "VC"), ("1", "±1", "VC"), ("", "", ""),
                ("99", "±2", "MT"), ("6", "±1", "VC"),
            ]),
            _row("3. Raw Material", "1  Chemical composition", "As per drawing / TC", "", "TC"),
            _row("3. Raw Material", "2  Mechanical properties", "As per drawing / TC", "", "TC"),
        ],
    },
    "inc520": {
        "name": "520-004-110 SPREADER PLATES SCREEN BOX",
        "title": "INCOMING INSPECTION REPORT",
        "company": "Metco India Pvt. Ltd., Alwar",
        "part_number": "520-004-110",
        "part_name": "SPREADER PLATES SCREEN BOX",
        "customer": "Metco india pvt ltd",
        "obs_groups": [("Vendor", 5), ("Metco", 5)],
        "note": "General tolerances taken from N11477752 & Assembly Requirement (VC Vernier Calliper, BP Bevel protector, TG Thread gauge, MT Measuring Tape, WG Weld gauge, RG Radius Gauge)",
        "rows": [
            _row("1. Visual appearance", "A  Surface Finish", "Grinding Marks, Material handling Defects etc."),
            _row("1. Visual appearance", "B  Welding Quality", "Free from Porosity, blow holes, Undercuts, Weld Spatters, slag and other welding defects"),
            _row("1. Visual appearance", "C  Weld Dimensions", "Uniformity, Throat/Leg Length"),
            _row("1. Visual appearance", "D  Surface Preparation", "Verify in process if item offered at primer/painted condition"),
            _row("1. Visual appearance", "E  (Primer) DFT", ""),
            _row("1. Visual appearance", "F  Colour Appearance Finishing", "Strip Coating, Uniformity of DFT, Paint/Primer flow etc."),
            _row("1. Visual appearance", "G  Anti Rust on Machined Surface", ""),
            _row("1. Visual appearance", "H  Fitup of all child parts check", ""),
            _row("1. Visual appearance", "I  Hard Punching", ""),
            _row("2. Item Dimensions", "1  DISTANCE", "508", "±1", "MT"),
            _row("2. Item Dimensions", "2  CSK HOLE", "5 X 45°", "±1°", "DP"),
            _row("2. Item Dimensions", "3  DISTANCE", "131", "±2", "MT"),
            _row("2. Item Dimensions", "4  DISTANCE", "5", "±0.20", "VC"),
            _row("2. Item Dimensions", "5  THICKNESS", "8", "(+12.5%, -5%)", "VC"),
            _row("2. Item Dimensions", "6  ANGLE", "45°", "±1°", "DP"),
            _row("3. Raw Material", "1) 2) 3)", "Status after self verification of TC's as per STD./ N Doc"),
        ],
    },
    "inc710639": {
        "name": "71063917032 BODY ADAPTER RING",
        "title": "INCOMING INSPECTION REPORT",
        "company": "Metco India Pvt. Ltd. Alwar",
        "part_number": "71063917032",
        "part_name": "BODY ADAPTER RING",
        "customer": "IE IZQ INDIA PVT LTD",
        "rows": [
            _row("1. Visual Appearance", "A  Surface Finish", "No dent, scratch, rust"),
            _row("1. Visual Appearance", "B  Welding Quality", "No crack, porosity"),
            _row("1. Visual Appearance", "C  Weld dimensions", "As per drawing"),
            _row("1. Visual Appearance", "D  Profile / free from twist", "As per drawing"),
            _row("1. Visual Appearance", "E  Burrs, sharp edges", "Removed"),
            _row("1. Visual Appearance", "F  Colour appearance", "As per drawing"),
            _row("1. Visual Appearance", "G  Anti rust / machined surface", "Oil applied"),
            _row("1. Visual Appearance", "H  Part marking", "As per drawing"),
            _row("2. Item Dimensions", "1  Diameter", "R820", "±1", "VC"),
            _row("2. Item Dimensions", "2  Diameter", "3.346\"", "±1", "VC"),
            _row("2. Item Dimensions", "3  Chamfer", "—", "—", "VC"),
            _row("2. Item Dimensions", "4  Diameter", "—", "—", "VC"),
            _row("2. Item Dimensions", "5  Height", "—", "—", "HT"),
            _row("2. Item Dimensions", "6  Outer diameter", "Ø830", "±0.5", "VC"),
            _row("2. Item Dimensions", "7  Inner diameter", "Ø820", "±0.5", "VC"),
            _row("2. Item Dimensions", "8  Dimension", "25", "±1", "MT"),
            _row("2. Item Dimensions", "9  Dimension", "40", "±1", "MT"),
            _row("2. Item Dimensions", "10  Dimension", "2 x 180°", "±1", "HT"),
            _row("2. Item Dimensions", "11  Angle", "45°", "±1", "BG"),
            _row("2. Item Dimensions", "12  Dimension", "120°", "±1", "HT"),
            _row("2. Item Dimensions", "13  Dimension", "Ø30", "±0.2", "VC"),
            _row("2. Item Dimensions", "14  Angle", "30°", "±1", "BG"),
            _row("2. Item Dimensions", "15  Angle", "45°", "±1", "BG"),
            _row("2. Item Dimensions", "16  Angle", "15°", "±1", "BG"),
            _row("2. Item Dimensions", "17  Angle", "15°", "±1", "BG"),
            _row("3. Raw Material", "1  Chemical composition", "As per drawing / TC", "", "TC"),
            _row("3. Raw Material", "2  Mechanical properties", "As per drawing / TC", "", "TC"),
        ],
    },
}

INCOMING_FIELDS: list[tuple[str, str, str]] = [
    ("inc_rev", "Rev No.", ""),
    ("inc_po_no", "PO No.", ""),
    ("inc_grn_no", "GRN No.", ""),
    ("inc_supplier", "Supplier Name", ""),
    ("inc_customer", "Customer Name", ""),
    ("inc_date", "Date", ""),
    ("inc_serial", "Serial No.", ""),
    ("inc_sample", "Sample size", "100% checked by vendor"),
    ("inc_result", "Result (Accepted / Rejected / Accepted on deviation)", ""),
    ("inc_prepared_by", "Prepared By", ""),
    ("inc_approved_by", "Approved By", ""),
]


def format_ids() -> list[str]:
    return list(FORMATS)
