"""Regression tests for scripts/resume_highlighter.py using synthetic fixture PDFs."""

from __future__ import annotations

from datetime import date
import json
from pathlib import Path
import subprocess
import sys

import pymupdf

REPO_ROOT = Path(__file__).resolve().parents[3]
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import resume_highlighter as rh  # noqa: E402


def _make_sample_resume_pdf(dest: Path) -> Path:
    doc = pymupdf.open()
    page = doc.new_page(width=612, height=792)
    lines = [
        (72, 48, "Sample Candidate  |  Seattle, WA"),
        (72, 92, "Senior Software Engineer | Example Corp       Sep 2025 to Aug 2026"),
        (72, 118, "- Architected built a RAG recommendation service on AWS Bedrock."),
        (72, 144, "- Delivered 4 REST APIs,10 frontend capabilities across core teams."),
        (72, 190, "Skills: Python, Java, AWS, Distributed Systems, Observability"),
    ]
    for x, y, text in lines:
        page.insert_text((x, y), text, fontsize=10)
    doc.save(str(dest))
    doc.close()
    return dest


def test_detect_basic_resume_issues_finds_typos_spacing_and_date() -> None:
    sample_text = "\n".join(
        [
            "Sample Candidate | Seattle, WA",
            "Senior Software Engineer | Example Corp  Sep 2025 to Aug 2026",
            "- Architected built a RAG recommendation service ($250,000 saved).",
            "- Delivered 4 REST APIs,10 frontend capabilities cleanly.",
        ]
    )
    issues = rh.detect_basic_resume_issues(sample_text, today=date(2026, 12, 10))
    titles = [i["title"] for i in issues]

    assert any("Architected built" in t for t in titles)
    assert any("APIs,10" in t for t in titles)
    assert any("Aug 2026" in t for t in titles)
    # Thousands separator must not trigger a false missing-comma-space warning.
    assert not any("250,000" in t for t in titles)


def test_annotate_resume_pdf_generates_png_pdf_manifest_and_offline_html(tmp_path: Path) -> None:
    pdf_path = _make_sample_resume_pdf(tmp_path / "Sample_Resume.pdf")
    out_dir = tmp_path / "review"

    manifest = rh.annotate_resume_pdf(
        pdf_path,
        {
            "eyebrow": "Test Review",
            "title": "Sample Review",
            "summary": "Synthetic JD comparison",
            "items": [
                {
                    "id": 1,
                    "kind": "win",
                    "tag": "Free Win",
                    "title": "Highlight Skills Line",
                    "query": "Skills:",
                    "full_line": True,
                    "current": "Skills: Python",
                    "suggested": "Add </script> safe note: Python, KQL",
                    "why": "Verifies safe escaping and full-line rect clamping.",
                }
            ],
        },
        out_dir,
        zoom=2.0,
        auto_audit=True,
    )

    assert manifest["itemCount"] >= 4
    assert manifest["unmatchedQueries"] == []
    assert (out_dir / "resume-page-1.png").exists()
    assert (out_dir / "manifest.json").exists()

    highlighted_pdf = out_dir / "Sample_Resume_Highlighted.pdf"
    assert highlighted_pdf.exists()
    with pymupdf.open(str(highlighted_pdf)) as out_doc:
        annots = list(out_doc[0].annots() or [])
        assert len(annots) >= 4

    html_text = (out_dir / "index.html").read_text(encoding="utf-8")
    assert "http://" not in html_text and "https://" not in html_text
    assert "<\\/script>" in html_text

    saved_manifest = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
    for item in saved_manifest["items"]:
        for box in item["boxes"]:
            assert 0.0 <= box["x"] <= 100.0
            assert 0.0 <= box["y"] <= 100.0
            assert 0.0 < box["w"] <= 100.0
            assert 0.0 < box["h"] <= 100.0


def test_cli_auto_audit_exits_cleanly(tmp_path: Path) -> None:
    pdf_path = _make_sample_resume_pdf(tmp_path / "Cli_Resume.pdf")
    out_dir = tmp_path / "cli_out"
    proc = subprocess.run(
        [
            sys.executable,
            str(SCRIPTS_DIR / "resume_highlighter.py"),
            "--pdf",
            str(pdf_path),
            "--auto-audit",
            "--out",
            str(out_dir),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    payload = json.loads(proc.stdout.strip().splitlines()[-1])
    assert payload["ok"] is True
    assert payload["itemCount"] >= 3
    assert Path(payload["htmlPath"]).exists()
