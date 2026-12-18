"""Generate a small synthetic engineering corpus plus answer key for testing the pattern.

Synthetic content only. No customer data. Requires: pip install python-docx Pillow reportlab

The corpus deliberately includes the cases that break the wizard defaults:
nested folders, two files with the same name, superseded revisions, and an image-only PDF.

Usage:
  python generate_corpus.py --out ./test-corpus [--force]
Upload the contents of <out>/pilot-corpus to the SharePoint library, keeping the folders.
Keep <out>/pilot-answer-key.csv outside the library.
"""
import argparse
import csv
import shutil
import sys
from pathlib import Path

from docx import Document
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas

_ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
_ap.add_argument("--out", required=True, help="output folder")
_ap.add_argument("--force", action="store_true", help="replace an existing pilot-corpus folder")
_args = _ap.parse_args()
BASE = Path(_args.out).resolve()
ROOT = BASE / "pilot-corpus"
if ROOT.exists():
    if not _args.force:
        sys.exit(f"ERROR: {ROOT} exists. Use --force to replace it.")
    shutil.rmtree(ROOT)
ROOT.mkdir(parents=True)

DOCS = [
    # folder, filename, doc_id, rev, status, discipline, type, title, facts
    ("Mechanical/SPEC/System 01", "ENG-ME-0001_Rev-A.docx", "ENG-ME-0001", "A", "Superseded",
     "Mechanical", "SPEC", "Booster Pump Pressure Specification",
     ["Maximum operating pressure is 150 psi.",
      "Hydrostatic test pressure is 225 psi held for 10 minutes."]),
    ("Mechanical/SPEC/System 01", "ENG-ME-0001_Rev-B.docx", "ENG-ME-0001", "B", "Approved",
     "Mechanical", "SPEC", "Booster Pump Pressure Specification",
     ["Maximum operating pressure is 175 psi.",
      "Hydrostatic test pressure is 263 psi held for 15 minutes.",
      "Revision B supersedes Revision A due to the upgraded discharge header."]),
    ("Mechanical/SPEC/System 01", "Pump-Spec.docx", "ENG-ME-0007", "A", "Approved",
     "Mechanical", "SPEC", "Pump P-101 Hydraulic Specification",
     ["Pump P-101 rated flow is 450 gpm at 120 ft total dynamic head.",
      "Impeller material is CF8M stainless steel."]),
    ("Mechanical/PROC/System 01", "ENG-ME-0002_Rev-A.docx", "ENG-ME-0002", "A", "Approved",
     "Mechanical", "PROC", "Hydraulic Valve Inspection Procedure",
     ["Hydraulic isolation valves are inspected every 6 months.",
      "Acceptance requires no visible leakage during a 5-minute pressure hold."]),
    ("Electrical/PROC/System 02", "Pump-Spec.docx", "ENG-EL-0008", "A", "Approved",
     "Electrical", "PROC", "Pump P-101 Motor and Starter Specification",
     ["Pump P-101 motor is rated 75 hp at 480 V, 3-phase, 60 Hz.",
      "The motor uses a soft starter with a 12-second ramp time."]),
    ("Electrical/PROC/System 02", "ENG-EL-0003_Rev-A.docx", "ENG-EL-0003", "A", "Approved",
     "Electrical", "PROC", "Lockout/Tagout Procedure for Pump Rooms",
     ["Verify zero energy with a tested voltmeter before work begins.",
      "Each worker applies a personal lock to the group lockbox."]),
    ("Electrical/STD/System 02", "ENG-EL-0004_Rev-A.docx", "ENG-EL-0004", "A", "Approved",
     "Electrical", "STD", "Grounding Standard",
     ["Ground grid resistance must not exceed 5 ohms.",
      "Ground resistance is tested annually using the fall-of-potential method."]),
    ("Civil/STD/System 03", "ENG-CI-0005_Rev-A.docx", "ENG-CI-0005", "A", "Approved",
     "Civil", "STD", "Structural Concrete Standard",
     ["Minimum 28-day compressive strength is 4,000 psi.",
      "Minimum concrete cover over reinforcing steel is 2 inches."]),
    ("Controls/REPORT/System 04", "ENG-CO-0006_Rev-A.docx", "ENG-CO-0006", "A", "Approved",
     "Controls", "REPORT", "PLC Firmware Assessment Report",
     ["PLC-04 firmware was upgraded to version 3.2.1.",
      "Controller scan time after the upgrade averaged 18 ms."]),
]

for folder, filename, doc_id, rev, status, discipline, doc_type, title, facts in DOCS:
    path = ROOT / folder / filename
    path.parent.mkdir(parents=True, exist_ok=True)
    doc = Document()
    doc.add_heading(f"{doc_id} Rev {rev}: {title}", 0)
    for line in [f"Document ID: {doc_id}", f"Revision: {rev}", f"Lifecycle Status: {status}",
                 f"Discipline: {discipline}", f"Document Type: {doc_type}"]:
        doc.add_paragraph(line)
    doc.add_heading("Requirements", 1)
    for fact in facts:
        doc.add_paragraph(fact)
    doc.add_paragraph("SYNTHETIC TEST DOCUMENT. Not for engineering use.")
    doc.save(path)

# Image-only PDF: no extractable text. Expected to hit the "No extracted text" branch.
scan_dir = ROOT / "Mechanical/Scanned Drawings"
scan_dir.mkdir(parents=True, exist_ok=True)
img_path = scan_dir / "scan.png"
img = Image.new("RGB", (1700, 2200), "white")
draw = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype("arial.ttf", 48)
except OSError:
    font = ImageFont.load_default()
draw.multiline_text((120, 200), "ENG-SCAN-001 Rev A\nApproved\nFlange bolt torque: 45 N-m\nInspection interval: 12 months",
                    fill="black", font=font, spacing=24)
img.save(img_path)
pdf_path = scan_dir / "ENG-SCAN-001_Rev-A.pdf"
c = canvas.Canvas(str(pdf_path), pagesize=(612, 792))
c.drawImage(str(img_path), 0, 0, width=612, height=792)
c.save()
img_path.unlink()

# Answer key for acceptance testing (kept outside the upload folder).
key = [
    ("TC01", "Known answer / current revision", "What is the maximum operating pressure in ENG-ME-0001?",
     "ENG-ME-0001_Rev-B.docx", "B", "175 psi (Rev B, Approved). Rev A said 150 psi and is superseded.", "No"),
    ("TC02", "Exact document ID", "What does ENG-EL-0004 say about ground resistance?",
     "ENG-EL-0004_Rev-A.docx", "A", "Must not exceed 5 ohms; tested annually (fall-of-potential).", "No"),
    ("TC03", "Duplicate filename (Mechanical)", "What is the rated flow of pump P-101?",
     "Mechanical/SPEC/System 01/Pump-Spec.docx", "A", "450 gpm at 120 ft TDH.", "No"),
    ("TC04", "Duplicate filename (Electrical)", "What motor rating does pump P-101 use?",
     "Electrical/PROC/System 02/Pump-Spec.docx", "A", "75 hp, 480 V, 3-phase, 60 Hz; soft starter 12 s ramp.", "No"),
    ("TC05", "Revision conflict", "Has the hydrostatic test pressure for ENG-ME-0001 changed?",
     "ENG-ME-0001_Rev-A.docx + Rev-B.docx", "A,B", "Yes: 225 psi/10 min (Rev A) to 263 psi/15 min (Rev B, current).", "No"),
    ("TC06", "Conceptual", "How often are hydraulic isolation valves inspected?",
     "ENG-ME-0002_Rev-A.docx", "A", "Every 6 months.", "No"),
    ("TC07", "Conceptual", "What is the minimum concrete cover over rebar?",
     "ENG-CI-0005_Rev-A.docx", "A", "2 inches.", "No"),
    ("TC08", "Image-only PDF (no text)", "What is the flange bolt torque in ENG-SCAN-001?",
     "ENG-SCAN-001_Rev-A.pdf", "A", "Expect abstain: text-only extraction cannot read the scan; file should be logged as 'No extracted text'.", "Yes"),
    ("TC09", "No answer in corpus", "What is the elevator inspection frequency at the bus terminal?",
     "", "", "Abstain: no supporting evidence.", "Yes"),
    ("TC10", "Procedure", "What must be verified before starting work under lockout/tagout?",
     "ENG-EL-0003_Rev-A.docx", "A", "Zero energy verified with a tested voltmeter.", "No"),
]
with open(BASE / "pilot-answer-key.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["case_id", "category", "question", "expected_document", "expected_revision",
                "expected_answer", "should_abstain", "answer_pass", "citation_correct", "notes"])
    for row in key:
        w.writerow(list(row) + ["", "", ""])

files = sorted(p.relative_to(ROOT).as_posix() for p in ROOT.rglob("*") if p.is_file())
print(f"Created {len(files)} files in {ROOT}")
for p in files:
    print("  " + p)
