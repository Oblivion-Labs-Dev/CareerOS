"""Reusable Visual Resume Highlighter & Reviewer for CareerOS.

Generates:
1. High-resolution PNG renders of every page of a resume PDF.
2. A native color-annotated PDF (``<stem>_Highlighted.pdf``) with popup notes.
3. A self-contained Dark/Light interactive HTML reviewer (``index.html``) with
   numbered click-to-inspect highlight boxes, category filters, and Copy buttons.
4. A machine-readable ``manifest.json`` with normalized coordinates (0-100%).

Zero external JS/CSS dependencies and zero network calls.
"""

from __future__ import annotations

import argparse
import calendar
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import html
import json
from pathlib import Path
import re
from typing import Any

import pymupdf

ANNOT_COLORS: dict[str, tuple[float, float, float]] = {
    "fix": (0.98, 0.35, 0.35),
    "win": (0.08, 0.78, 0.65),
    "gap": (0.68, 0.45, 0.98),
}

_MONTH_NUM: dict[str, int] = {
    abbr.lower(): idx for idx, abbr in enumerate(calendar.month_abbr) if abbr
} | {
    full.lower(): idx for idx, full in enumerate(calendar.month_name) if full
}

_DOUBLE_VERB_RE = re.compile(
    r"\b(architected|designed|built|developed|led|engineered|implemented|owned)\s+"
    r"(built|created|implemented|designed|developed)\b",
    re.IGNORECASE,
)
_REPEAT_WORD_RE = re.compile(r"\b([A-Za-z]{2,})\s+\1\b", re.IGNORECASE)
_COMMA_SPACE_RE = re.compile(r"\b[A-Za-z0-9._+-]+,(?=[A-Za-z0-9])[A-Za-z0-9._+-]+\b")
_RECENT_END_DATE_RE = re.compile(
    r"(?:^|\b)(?:[A-Za-z]{3,9}\s+20\d{2}\s*(?:to|[-–—])\s*"
    r"(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|"
    r"Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
    r"\s+(20\d{2}))",
    re.IGNORECASE | re.MULTILINE,
)


def compute_normalized_box(
    rect: Any,
    page_width: float,
    page_height: float,
    *,
    pad_x: float = 2.0,
    pad_y: float = 1.5,
) -> dict[str, float]:
    """Convert a PyMuPDF top-left Rect into clamped 0-100% overlay coordinates."""
    if page_width <= 0 or page_height <= 0:
        raise ValueError("Page dimensions must be positive")
    x0 = max(0.0, float(rect.x0) - pad_x)
    y0 = max(0.0, float(rect.y0) - pad_y)
    x1 = min(page_width, float(rect.x1) + pad_x)
    y1 = min(page_height, float(rect.y1) + pad_y)
    return {
        "x": round(x0 / page_width * 100.0, 3),
        "y": round(y0 / page_height * 100.0, 3),
        "w": round(max(0.5, (x1 - x0) / page_width * 100.0), 3),
        "h": round(max(0.5, (y1 - y0) / page_height * 100.0), 3),
    }


def _month_diff(earlier_year: int, earlier_month: int, later: date) -> int:
    return (later.year - earlier_year) * 12 + (later.month - earlier_month)


def detect_basic_resume_issues(text: str, *, today: date | None = None) -> list[dict[str, Any]]:
    """Run fast deterministic hygiene checks on extracted resume text."""
    ref_today = today or date.today()
    items: list[dict[str, Any]] = []
    seen_queries: set[str] = set()

    def _add(
        kind: str,
        tag: str,
        title: str,
        query: str,
        current: str,
        suggested: str,
        why: str,
    ) -> None:
        key = query.strip().lower()
        if not key or key in seen_queries:
            return
        seen_queries.add(key)
        items.append(
            {
                "kind": kind,
                "tag": tag,
                "title": title,
                "query": query.strip(),
                "full_line": False,
                "current": current.strip(),
                "suggested": suggested.strip(),
                "why": why.strip(),
            }
        )

    for match in _DOUBLE_VERB_RE.finditer(text):
        phrase = match.group(0)
        _add(
            kind="fix",
            tag="Must Fix · Grammar Typo",
            title=f"Fix double verb ('{phrase}')",
            query=phrase,
            current=phrase,
            suggested=f"{match.group(1)} and {match.group(2)}",
            why="Repeated or missing conjunction between two action verbs stands out in manual reviews.",
        )

    for match in _REPEAT_WORD_RE.finditer(text):
        phrase = match.group(0)
        _add(
            kind="fix",
            tag="Must Fix · Repeated Word",
            title=f"Remove repeated word ('{phrase}')",
            query=phrase,
            current=phrase,
            suggested=match.group(1),
            why="Duplicate consecutive words usually indicate an unproofed line edit.",
        )

    for match in _COMMA_SPACE_RE.finditer(text):
        token = match.group(0)
        left, right = token.split(",", 1)
        # Skip numeric thousands separators such as 100,000 or $250,000.
        if left.isdigit() and right.isdigit():
            continue
        _add(
            kind="fix",
            tag="Must Fix · Spacing Typo",
            title=f"Add missing space after comma ('{token}')",
            query=token,
            current=token,
            suggested=f"{left}, {right}",
            why="Clean punctuation spacing improves ATS tokenization and visual polish.",
        )

    # Check the top experience range first so an older prior role does not trigger false alarms.
    first_date_match = _RECENT_END_DATE_RE.search(text)
    if first_date_match:
        mon_num = _MONTH_NUM.get(first_date_match.group(1).lower()[:3])
        year_num = int(first_date_match.group(2))
        if mon_num:
            months_ago = _month_diff(year_num, mon_num, ref_today)
            if 1 <= months_ago <= 12:
                raw_span = first_date_match.group(0).strip()
                _add(
                    kind="fix",
                    tag="Must Fix · Date Check",
                    title=f"Verify latest role end date ('{raw_span}')",
                    query=raw_span,
                    current=raw_span,
                    suggested=f"Verify whether current role should read 'Present' (today is {ref_today.strftime('%b %Y')})",
                    why=f"Ends {months_ago} month(s) before {ref_today.strftime('%b %Y')}; verify accuracy so recruiters do not misread an active role as a gap.",
                )

    for idx, item in enumerate(items, start=1):
        item["id"] = idx
    return items


def _normalize_annotation_specs(
    raw: list[dict[str, Any]] | dict[str, Any],
) -> tuple[dict[str, str], list[dict[str, Any]]]:
    if isinstance(raw, dict):
        meta = {
            "eyebrow": str(raw.get("eyebrow") or "CareerOS · Visual Resume Review"),
            "title": str(raw.get("title") or "Resume Review — Highlighted Changes"),
            "summary": str(raw.get("summary") or "Click any numbered highlight on the resume or card on the right to inspect the suggested change."),
        }
        items = list(raw.get("items") or [])
    else:
        meta = {
            "eyebrow": "CareerOS · Visual Resume Review",
            "title": "Resume Review — Highlighted Changes",
            "summary": "Click any numbered highlight on the resume or card on the right to inspect the suggested change.",
        }
        items = list(raw)

    normalized: list[dict[str, Any]] = []
    for idx, entry in enumerate(items, start=1):
        kind = str(entry.get("kind") or "fix").lower()
        if kind not in ANNOT_COLORS:
            kind = "fix"
        targets: list[dict[str, Any]] = []
        if entry.get("query"):
            targets.append(
                {
                    "query": str(entry["query"]),
                    "full_line": bool(entry.get("full_line", False)),
                    "page": int(entry.get("page", 0)),
                }
            )
        if entry.get("extra_query"):
            targets.append(
                {
                    "query": str(entry["extra_query"]),
                    "full_line": bool(entry.get("extra_full_line", False)),
                    "page": int(entry.get("extra_page", entry.get("page", 0))),
                }
            )
        for extra in entry.get("extra_queries") or []:
            if isinstance(extra, dict) and extra.get("query"):
                targets.append(
                    {
                        "query": str(extra["query"]),
                        "full_line": bool(extra.get("full_line", False)),
                        "page": int(extra.get("page", entry.get("page", 0))),
                    }
                )
        normalized.append(
            {
                "id": int(entry.get("id") or idx),
                "kind": kind,
                "tag": str(entry.get("tag") or kind.upper()),
                "title": str(entry.get("title") or entry.get("query") or f"Item {idx}"),
                "current": str(entry.get("current") or entry.get("query") or ""),
                "suggested": str(entry.get("suggested") or ""),
                "why": str(entry.get("why") or ""),
                "targets": targets,
            }
        )
    return meta, normalized


def build_html_viewer(
    *,
    meta: dict[str, str],
    pages: list[dict[str, Any]],
    items: list[dict[str, Any]],
    highlighted_pdf_name: str,
) -> str:
    """Build a standalone, zero-dependency Dark/Light HTML resume reviewer."""
    payload = {
        "pages": pages,
        "items": [
            {
                "id": item["id"],
                "kind": item["kind"],
                "tag": item["tag"],
                "title": item["title"],
                "current": item["current"],
                "suggested": item["suggested"],
                "why": item["why"],
                "boxes": item["boxes"],
            }
            for item in items
        ],
    }
    safe_json = json.dumps(payload, ensure_ascii=False).replace("</", "<\\/")
    fix_count = sum(1 for i in items if i["kind"] == "fix")
    win_count = sum(1 for i in items if i["kind"] == "win")
    gap_count = sum(1 for i in items if i["kind"] == "gap")

    esc_eyebrow = html.escape(meta["eyebrow"])
    esc_title = html.escape(meta["title"])
    esc_summary = html.escape(meta["summary"])
    esc_pdf = html.escape(highlighted_pdf_name)

    return f"""<!doctype html>
<html lang="en" data-theme="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{esc_title}</title>
    <style>
      :root {{
        --bg: #071019;
        --bg-radial-1: rgba(20, 184, 166, 0.16);
        --bg-radial-2: rgba(59, 130, 246, 0.14);
        --surface: rgba(15, 25, 38, 0.88);
        --surface-2: rgba(21, 34, 52, 0.94);
        --border: rgba(148, 163, 184, 0.2);
        --border-strong: rgba(20, 184, 166, 0.45);
        --text: #f1f5f9;
        --muted: #94a3b8;
        --paper-shadow: 0 28px 70px rgba(0, 0, 0, 0.65);
        --fix: #fb7185;
        --fix-bg: rgba(251, 113, 133, 0.24);
        --win: #2dd4bf;
        --win-bg: rgba(45, 212, 191, 0.22);
        --gap: #c084fc;
        --gap-bg: rgba(192, 132, 252, 0.22);
      }}
      [data-theme="light"] {{
        --bg: #f3efe6;
        --bg-radial-1: rgba(20, 184, 166, 0.14);
        --bg-radial-2: rgba(14, 165, 233, 0.12);
        --surface: rgba(255, 253, 248, 0.94);
        --surface-2: #ffffff;
        --border: rgba(15, 23, 42, 0.13);
        --border-strong: rgba(13, 148, 136, 0.48);
        --text: #0f172a;
        --muted: #475569;
        --paper-shadow: 0 22px 54px rgba(15, 23, 42, 0.18);
        --fix: #e11d48;
        --fix-bg: rgba(225, 29, 72, 0.2);
        --win: #0d9488;
        --win-bg: rgba(13, 148, 136, 0.19);
        --gap: #7c3aed;
        --gap-bg: rgba(124, 58, 237, 0.18);
      }}
      * {{ box-sizing: border-box; }}
      html, body {{
        margin: 0;
        min-height: 100%;
        font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif;
        background:
          radial-gradient(circle at 12% 10%, var(--bg-radial-1), transparent 42%),
          radial-gradient(circle at 86% 14%, var(--bg-radial-2), transparent 45%),
          var(--bg);
        color: var(--text);
      }}
      ::view-transition-old(root), ::view-transition-new(root) {{ animation: none; mix-blend-mode: normal; }}
      ::view-transition-new(root) {{
        clip-path: circle(0px at var(--vt-x, 50%) var(--vt-y, 50%));
        animation: vt-circle 0.85s cubic-bezier(0.45, 0.05, 0.25, 1) forwards;
      }}
      @keyframes vt-circle {{ to {{ clip-path: circle(var(--vt-r, 1800px) at var(--vt-x, 50%) var(--vt-y, 50%)); }} }}
      @media (prefers-reduced-motion: reduce) {{ ::view-transition-new(root) {{ animation-duration: 0.01s; }} }}

      .topbar {{
        position: sticky; top: 0; z-index: 30;
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
        padding: 14px 24px; background: var(--surface); border-bottom: 1px solid var(--border); backdrop-filter: blur(16px);
      }}
      .brand {{ display: flex; flex-direction: column; gap: 2px; }}
      .brand-eyebrow {{ font-size: 11px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--win); }}
      .brand h1 {{ margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.02em; }}
      .controls {{ display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }}
      .pill-btn, .pill-link {{
        display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px; border-radius: 999px;
        border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
        font-family: inherit; font-size: 12.5px; font-weight: 600; text-decoration: none; cursor: pointer;
        transition: transform 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
      }}
      .pill-btn:hover, .pill-link:hover {{ transform: translateY(-1px); border-color: var(--border-strong); }}
      .pill-btn[data-active="true"] {{ border-color: var(--win); background: color-mix(in srgb, var(--win) 16%, var(--surface-2)); }}
      .pill-link.primary {{ background: linear-gradient(135deg, #14b8a6, #0d9488); border-color: rgba(255,255,255,0.25); color: #fff; }}
      .dot {{ width: 8px; height: 8px; border-radius: 50%; }}
      .dot.fix {{ background: var(--fix); }} .dot.win {{ background: var(--win); }} .dot.gap {{ background: var(--gap); }}

      .workspace {{
        max-width: 1440px; margin: 0 auto; padding: 20px 24px 36px;
        display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(360px, 0.9fr); gap: 22px; align-items: start;
      }}
      @media (max-width: 1080px) {{ .workspace {{ grid-template-columns: 1fr; }} }}
      .pages-col {{ display: grid; gap: 18px; }}
      .paper-shell {{
        position: relative; width: 100%; background: #fff; border-radius: 16px;
        overflow: hidden; box-shadow: var(--paper-shadow); border: 1px solid var(--border);
      }}
      .paper-shell img {{ display: block; width: 100%; height: 100%; object-fit: contain; user-select: none; }}
      .overlay-layer {{ position: absolute; inset: 0; pointer-events: none; }}
      .overlay-layer.hidden {{ opacity: 0; }}
      .hl-box {{
        position: absolute; pointer-events: auto; border-radius: 4px; cursor: pointer;
        border: 2px solid transparent; transition: transform 0.16s ease, box-shadow 0.16s ease, opacity 0.18s ease;
      }}
      .hl-box[data-kind="fix"] {{ background: var(--fix-bg); border-color: var(--fix); }}
      .hl-box[data-kind="win"] {{ background: var(--win-bg); border-color: var(--win); }}
      .hl-box[data-kind="gap"] {{ background: var(--gap-bg); border-color: var(--gap); }}
      .hl-box[data-dim="true"] {{ opacity: 0.2; }}
      .hl-box[data-selected="true"], .hl-box:hover {{
        transform: scale(1.015);
        box-shadow: 0 0 0 3px rgba(255,255,255,0.9), 0 6px 18px rgba(0,0,0,0.35);
        z-index: 8;
      }}
      .hl-pin {{
        position: absolute; top: -9px; left: -9px; width: 19px; height: 19px; border-radius: 50%;
        display: grid; place-items: center; font-size: 10.5px; font-weight: 800; color: #fff;
        box-shadow: 0 2px 6px rgba(0,0,0,0.4);
      }}
      .hl-box[data-kind="fix"] .hl-pin {{ background: var(--fix); }}
      .hl-box[data-kind="win"] .hl-pin {{ background: var(--win); }}
      .hl-box[data-kind="gap"] .hl-pin {{ background: var(--gap); }}

      .inspector {{
        position: sticky; top: 82px; display: flex; flex-direction: column; gap: 12px;
        max-height: calc(100vh - 102px); overflow-y: auto; padding-right: 4px;
      }}
      .summary-banner {{
        padding: 14px 16px; border-radius: 16px; background: var(--surface);
        border: 1px solid var(--border); font-size: 13px; line-height: 1.5; color: var(--muted);
      }}
      .card {{
        padding: 14px 16px; border-radius: 16px; background: var(--surface);
        border: 1px solid var(--border); cursor: pointer;
        transition: border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
      }}
      .card:hover {{ transform: translateY(-1px); }}
      .card[data-selected="true"] {{ border-color: var(--win); box-shadow: 0 0 0 1px var(--win), 0 14px 32px rgba(0,0,0,0.24); }}
      .card[data-selected="true"][data-kind="fix"] {{ border-color: var(--fix); box-shadow: 0 0 0 1px var(--fix), 0 14px 32px rgba(0,0,0,0.24); }}
      .card[data-selected="true"][data-kind="gap"] {{ border-color: var(--gap); box-shadow: 0 0 0 1px var(--gap), 0 14px 32px rgba(0,0,0,0.24); }}
      .card-head {{ display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; }}
      .card-title-wrap {{ display: flex; align-items: center; gap: 8px; }}
      .num-badge {{
        width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center;
        font-size: 11px; font-weight: 800; color: #fff; flex: none;
      }}
      [data-kind="fix"] .num-badge {{ background: var(--fix); }}
      [data-kind="win"] .num-badge {{ background: var(--win); }}
      [data-kind="gap"] .num-badge {{ background: var(--gap); }}
      .card h2 {{ margin: 0; font-size: 14px; font-weight: 700; }}
      .tag {{
        font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
        padding: 3px 8px; border-radius: 999px; white-space: nowrap;
      }}
      [data-kind="fix"] .tag {{ color: var(--fix); background: var(--fix-bg); }}
      [data-kind="win"] .tag {{ color: var(--win); background: var(--win-bg); }}
      [data-kind="gap"] .tag {{ color: var(--gap); background: var(--gap-bg); }}
      .diff-block {{ display: grid; gap: 6px; margin: 8px 0; font-size: 12.5px; }}
      .diff-line {{ padding: 7px 10px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2); line-height: 1.45; }}
      .diff-label {{
        display: flex; align-items: center; justify-content: space-between;
        font-size: 10px; font-weight: 800; letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); margin-bottom: 3px;
      }}
      .diff-now {{ text-decoration: line-through; opacity: 0.78; }}
      .copy-btn {{
        border: 1px solid var(--border); background: transparent; color: var(--text);
        border-radius: 999px; padding: 2px 8px; font-size: 10.5px; font-weight: 600; cursor: pointer;
      }}
      .copy-btn:hover {{ border-color: var(--win); }}
      .why {{ margin: 6px 0 0; font-size: 12.5px; line-height: 1.48; color: var(--muted); }}
    </style>
  </head>
  <body>
    <header class="topbar">
      <div class="brand">
        <span class="brand-eyebrow">{esc_eyebrow}</span>
        <h1>{esc_title}</h1>
      </div>
      <div class="controls">
        <button class="pill-btn" data-filter="all" data-active="true">All ({len(items)})</button>
        <button class="pill-btn" data-filter="fix" data-active="false"><span class="dot fix"></span>Must Fix ({fix_count})</button>
        <button class="pill-btn" data-filter="win" data-active="false"><span class="dot win"></span>Free Wins ({win_count})</button>
        <button class="pill-btn" data-filter="gap" data-active="false"><span class="dot gap"></span>Market Gaps ({gap_count})</button>
        <button class="pill-btn" id="toggle-highlights" data-active="true">Highlights: ON</button>
        <a class="pill-link primary" href="./{esc_pdf}" target="_blank" rel="noopener">Open Annotated PDF</a>
        <button class="pill-btn" id="toggle-theme">Light Mode</button>
      </div>
    </header>
    <main class="workspace">
      <section class="pages-col" id="pages-col" aria-label="Highlighted Resume PDF"></section>
      <aside class="inspector" id="inspector">
        <div class="summary-banner">{esc_summary}</div>
        <div id="cards-root" style="display: grid; gap: 12px;"></div>
      </aside>
    </main>
    <script>
      const DATA = {safe_json};
      let activeFilter = "all";
      let selectedId = DATA.items[0] ? DATA.items[0].id : null;
      let showHighlights = true;

      const pagesCol = document.getElementById("pages-col");
      const cardsRoot = document.getElementById("cards-root");

      function escapeHtml(s) {{
        return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      }}

      function render() {{
        pagesCol.innerHTML = "";
        DATA.pages.forEach((pg) => {{
          const shell = document.createElement("div");
          shell.className = "paper-shell";
          shell.style.aspectRatio = `${{pg.width}} / ${{pg.height}}`;
          const img = document.createElement("img");
          img.src = "./" + pg.image;
          img.alt = "Resume page " + pg.page;
          const layer = document.createElement("div");
          layer.className = "overlay-layer" + (showHighlights ? "" : " hidden");

          DATA.items.forEach((item) => {{
            const matches = activeFilter === "all" || item.kind === activeFilter;
            (item.boxes || []).filter((b) => b.page === pg.page).forEach((box, idx) => {{
              const el = document.createElement("div");
              el.className = "hl-box";
              el.dataset.kind = item.kind;
              el.dataset.selected = String(selectedId === item.id);
              el.dataset.dim = String(!matches);
              el.style.left = box.x + "%";
              el.style.top = box.y + "%";
              el.style.width = box.w + "%";
              el.style.height = box.h + "%";
              el.title = "#" + item.id + ": " + item.title;
              el.onclick = () => selectItem(item.id, true);
              if (idx === 0) {{
                const pin = document.createElement("span");
                pin.className = "hl-pin";
                pin.textContent = String(item.id);
                el.appendChild(pin);
              }}
              layer.appendChild(el);
            }});
          }});

          shell.appendChild(img);
          shell.appendChild(layer);
          pagesCol.appendChild(shell);
        }});

        const visible = DATA.items.filter((i) => activeFilter === "all" || i.kind === activeFilter);
        cardsRoot.innerHTML = "";
        visible.forEach((item) => {{
          const card = document.createElement("article");
          card.className = "card";
          card.id = "card-" + item.id;
          card.dataset.kind = item.kind;
          card.dataset.selected = String(selectedId === item.id);
          card.onclick = (e) => {{
            if (e.target.closest("button")) return;
            selectItem(item.id, false);
          }};
          card.innerHTML = `
            <div class="card-head">
              <div class="card-title-wrap">
                <span class="num-badge">${{item.id}}</span>
                <h2>${{escapeHtml(item.title)}}</h2>
              </div>
              <span class="tag">${{escapeHtml(item.tag.split("·")[0].trim())}}</span>
            </div>
            <div class="diff-block">
              <div class="diff-line">
                <div class="diff-label"><span>On your PDF now</span></div>
                <div class="diff-now">${{escapeHtml(item.current)}}</div>
              </div>
              <div class="diff-line">
                <div class="diff-label">
                  <span>Suggested improvement</span>
                  <button class="copy-btn" type="button">Copy</button>
                </div>
                <div>${{escapeHtml(item.suggested)}}</div>
              </div>
            </div>
            <p class="why">${{escapeHtml(item.why)}}</p>
          `;
          card.querySelector(".copy-btn").onclick = async (e) => {{
            e.stopPropagation();
            const btn = e.currentTarget;
            try {{
              await navigator.clipboard.writeText(item.suggested);
              btn.textContent = "Copied!";
              setTimeout(() => (btn.textContent = "Copy"), 1200);
            }} catch {{
              btn.textContent = "Copy failed";
            }}
          }};
          cardsRoot.appendChild(card);
        }});
      }}

      function selectItem(id, scrollCard) {{
        selectedId = id;
        render();
        if (scrollCard) {{
          document.getElementById("card-" + id)?.scrollIntoView({{ behavior: "smooth", block: "nearest" }});
        }}
      }}

      document.querySelectorAll("[data-filter]").forEach((btn) => {{
        btn.onclick = () => {{
          activeFilter = btn.dataset.filter;
          document.querySelectorAll("[data-filter]").forEach((b) => (b.dataset.active = String(b === btn)));
          render();
        }};
      }});

      document.getElementById("toggle-highlights").onclick = (e) => {{
        showHighlights = !showHighlights;
        e.currentTarget.textContent = showHighlights ? "Highlights: ON" : "Highlights: OFF";
        e.currentTarget.dataset.active = String(showHighlights);
        render();
      }};

      document.getElementById("toggle-theme").onclick = (e) => {{
        const htmlEl = document.documentElement;
        const next = htmlEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
        const btn = e.currentTarget;
        const rect = btn.getBoundingClientRect();
        htmlEl.style.setProperty("--vt-x", rect.left + rect.width / 2 + "px");
        htmlEl.style.setProperty("--vt-y", rect.top + rect.height / 2 + "px");
        htmlEl.style.setProperty("--vt-r", Math.hypot(window.innerWidth, window.innerHeight) + "px");
        const apply = () => {{
          htmlEl.setAttribute("data-theme", next);
          btn.textContent = next === "dark" ? "Light Mode" : "Dark Mode";
        }};
        if (document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {{
          document.startViewTransition(apply);
        }} else {{
          apply();
        }}
      }};

      render();
    </script>
  </body>
</html>
"""


def annotate_resume_pdf(
    pdf_path: str | Path,
    annotations: list[dict[str, Any]] | dict[str, Any] | None,
    out_dir: str | Path,
    *,
    title: str | None = None,
    eyebrow: str | None = None,
    summary: str | None = None,
    zoom: float = 3.0,
    auto_audit: bool = False,
) -> dict[str, Any]:
    """Render page PNGs, write a highlighted PDF, manifest JSON, and interactive HTML viewer."""
    src_pdf = Path(pdf_path).resolve()
    if not src_pdf.exists():
        raise FileNotFoundError(f"Resume PDF not found: {src_pdf}")
    dest_dir = Path(out_dir).resolve()
    dest_dir.mkdir(parents=True, exist_ok=True)

    with pymupdf.open(str(src_pdf)) as doc:
        extracted_text = "\n".join(page.get_text("text") for page in doc)
        if annotations is None or auto_audit:
            detected = detect_basic_resume_issues(extracted_text)
            if isinstance(annotations, dict):
                existing = list(annotations.get("items") or [])
                next_id = max((int(x.get("id") or i) for i, x in enumerate(existing, 1)), default=0) + 1
                for offset, d in enumerate(detected):
                    d["id"] = next_id + offset
                raw_spec: list[dict[str, Any]] | dict[str, Any] = {**annotations, "items": existing + detected}
            elif isinstance(annotations, list):
                existing = list(annotations)
                next_id = max((int(x.get("id") or i) for i, x in enumerate(existing, 1)), default=0) + 1
                for offset, d in enumerate(detected):
                    d["id"] = next_id + offset
                raw_spec = existing + detected
            else:
                raw_spec = detected
        else:
            raw_spec = annotations

        meta, items = _normalize_annotation_specs(raw_spec)
        if title:
            meta["title"] = title
        if eyebrow:
            meta["eyebrow"] = eyebrow
        if summary:
            meta["summary"] = summary

        pages_meta: list[dict[str, Any]] = []
        for idx, page in enumerate(doc):
            img_name = f"resume-page-{idx + 1}.png"
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            pix.save(str(dest_dir / img_name))
            pages_meta.append(
                {
                    "page": idx + 1,
                    "width": round(float(page.rect.width), 2),
                    "height": round(float(page.rect.height), 2),
                    "image": img_name,
                }
            )

        unmatched: list[dict[str, Any]] = []
        for item in items:
            boxes: list[dict[str, Any]] = []
            for tgt in item["targets"]:
                page_idx = max(0, min(len(doc) - 1, int(tgt.get("page", 0))))
                page = doc[page_idx]
                w, h = float(page.rect.width), float(page.rect.height)
                found = page.search_for(tgt["query"])
                if not found:
                    unmatched.append({"id": item["id"], "query": tgt["query"], "page": page_idx + 1})
                    continue
                rect = pymupdf.Rect(found[0])
                if tgt.get("full_line"):
                    rect.x1 = max(rect.x1, w - 48.0)
                annot = page.add_highlight_annot(rect)
                annot.set_colors(stroke=ANNOT_COLORS[item["kind"]])
                annot.set_opacity(0.32)
                annot.set_info(title=f"#{item['id']} {item['title']}", content=item["why"])
                annot.update()
                box = compute_normalized_box(rect, w, h)
                box["page"] = page_idx + 1
                boxes.append(box)
            item["boxes"] = boxes

        highlighted_pdf_name = f"{src_pdf.stem}_Highlighted.pdf"
        highlighted_pdf_path = dest_dir / highlighted_pdf_name
        doc.save(str(highlighted_pdf_path), garbage=4, deflate=True)

    html_str = build_html_viewer(
        meta=meta,
        pages=pages_meta,
        items=items,
        highlighted_pdf_name=highlighted_pdf_name,
    )
    html_path = dest_dir / "index.html"
    html_path.write_text(html_str, encoding="utf-8")

    manifest = {
        "sourcePdf": str(src_pdf),
        "highlightedPdf": str(highlighted_pdf_path),
        "htmlPath": str(html_path),
        "pages": pages_meta,
        "itemCount": len(items),
        "matchedBoxCount": sum(len(i["boxes"]) for i in items),
        "unmatchedQueries": unmatched,
        "items": [
            {
                "id": i["id"],
                "kind": i["kind"],
                "tag": i["tag"],
                "title": i["title"],
                "boxes": i["boxes"],
            }
            for i in items
        ],
    }
    manifest_path = dest_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def serve_directory(out_dir: Path, port: int) -> None:
    """Serve an annotated resume folder strictly on loopback 127.0.0.1."""
    handler = partial(SimpleHTTPRequestHandler, directory=str(out_dir))
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    print(f"Serving highlighted resume at http://127.0.0.1:{port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Highlight suggested resume edits and render Chrome viewer.")
    parser.add_argument("--pdf", required=True, help="Path to source resume PDF")
    parser.add_argument("--annotations", help="Path to annotations JSON file (optional; defaults to auto-audit)")
    parser.add_argument("--out", help="Output directory (defaults under apps/api/data/application_assistant/resume_reviews/)")
    parser.add_argument("--auto-audit", action="store_true", help="Include automatic deterministic typo/date hygiene checks")
    parser.add_argument("--title", help="Override HTML viewer heading")
    parser.add_argument("--eyebrow", help="Override HTML viewer eyebrow label")
    parser.add_argument("--summary", help="Override HTML summary banner")
    parser.add_argument("--zoom", type=float, default=3.0, help="PNG render zoom factor (default: 3.0)")
    parser.add_argument("--serve", action="store_true", help="Serve the generated viewer on 127.0.0.1")
    parser.add_argument("--port", type=int, default=5188, help="Loopback server port when --serve is set")
    args = parser.parse_args(argv)

    src_pdf = Path(args.pdf)
    if args.out:
        out_dir = Path(args.out)
    else:
        repo_root = Path(__file__).resolve().parent.parent
        out_dir = repo_root / "apps" / "api" / "data" / "application_assistant" / "resume_reviews" / src_pdf.stem

    annotations: list[dict[str, Any]] | dict[str, Any] | None = None
    if args.annotations:
        annotations = json.loads(Path(args.annotations).read_text(encoding="utf-8"))

    manifest = annotate_resume_pdf(
        src_pdf,
        annotations,
        out_dir,
        title=args.title,
        eyebrow=args.eyebrow,
        summary=args.summary,
        zoom=args.zoom,
        auto_audit=bool(args.auto_audit or not args.annotations),
    )
    print(json.dumps({"ok": True, "itemCount": manifest["itemCount"], "matchedBoxCount": manifest["matchedBoxCount"], "htmlPath": manifest["htmlPath"], "highlightedPdf": manifest["highlightedPdf"]}))
    if args.serve:
        serve_directory(out_dir, args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
