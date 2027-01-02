---
name: resume-visual-highlighter
description: >-
  Audit a resume PDF against real CareerOS job descriptions and open an
  interactive highlighted overlay + annotated PDF visibly in Chrome. Use when
  the user asks to highlight what needs to change on their resume, open their
  resume in Chrome with review callouts, compare a resume PDF to Tokyo/Japan or
  US JDs, or inspect ATS keyword gaps visually.
---

# Resume Visual Highlighter

Generate a crisp, pixel-aligned visual resume review (`index.html`, 3x PNG page renders, and `<stem>_Highlighted.pdf` with native PDF highlight annotations) using `scripts/resume_highlighter.py`, then open it visibly in signed-in Chrome.

## 1. Quick Mode (Auto Hygiene Check + Chrome Preview)

Runs deterministic checks (double verbs, missing comma spaces, recent ended dates) on any resume PDF and writes outputs inside the `.gitignore`d `apps/api/data/application_assistant/resume_reviews/` directory:

```powershell
python scripts/resume_highlighter.py --pdf path\to\Resume.pdf --auto-audit --serve --port 5188
```

## 2. Full JD-vs-Resume Audit Mode (Recommended)

1. Compare the candidate's resume text against real CareerOS job descriptions in the target market (for example, `JapanDev` / `RankedJP` / public Greenhouse, Lever, and Ashby JDs via `profile_match()` — zero paid LLM calls, zero application submissions).
2. Write a temporary annotations JSON file (in scratch/temp storage, **never** inside tracked git folders) shaped as:

```json
{
  "eyebrow": "CareerOS · Market JD Audit",
  "title": "Resume Review — Highlighted Changes",
  "summary": "Summary of top JD matches, language gates, and highest-leverage edits.",
  "items": [
    {
      "id": 1,
      "kind": "fix",
      "tag": "Must Fix · Header",
      "title": "Add target relocation / work-auth signal",
      "query": "City, ST",
      "current": "City, ST",
      "suggested": "Relocating to Target City (Work Auth / Visa Note)",
      "why": "Observed percentage of target JDs asking about relocation/visa."
    },
    {
      "id": 2,
      "kind": "win",
      "tag": "Free ATS Win · Keywords",
      "title": "Surface verified corpus keywords",
      "query": "existing phrase on resume",
      "extra_queries": [{ "query": "Skills:", "full_line": true }],
      "current": "Existing phrasing",
      "suggested": "Clear ATS phrasing grounded in verified work",
      "why": "Exact requirement from target JDs missing verbatim in the PDF."
    },
    {
      "id": 3,
      "kind": "gap",
      "tag": "Market Gap · Upskill",
      "title": "Top real technical gaps across target JDs",
      "query": "Languages:",
      "full_line": true,
      "current": "Current skills line",
      "suggested": "Do NOT pad unbacked skills; prioritize one real project.",
      "why": "Ranked gap percentages from analyzed postings."
    }
  ]
}
```

Supported `kind` values:
- `fix` (red) — typos, stale dates, header/location issues
- `win` (teal) — truthful wording upgrades already evidenced in work history
- `gap` (purple) — real JD gaps not yet evidenced

3. Run the highlighter and serve on `127.0.0.1`:

```powershell
python scripts/resume_highlighter.py `
  --pdf path\to\Resume.pdf `
  --annotations path\to\annotations.json `
  --serve --port 5188
```

## 3. Open Visibly in Chrome & Verify Alignment

1. Open `http://127.0.0.1:5188/` via `chrome-bridge` (`chrome_tabs_open` with `active: true`, then `chrome_tabs_activate` on that tab ID).
2. Confirm Chrome is focused on the Windows desktop (`GetForegroundWindow`, falling back to `WScript.Shell.AppActivate` if needed).
3. Capture a screenshot (`chrome_page_screenshot`) and inspect it to verify every highlight box (`#1..#N`) sits directly over its target phrase on the resume page. Check `manifest.json` (`unmatchedQueries`) if any query missed.

## Guardrails

- **Never commit private resumes, rendered PNGs, or personal PII** to git. Keep output inside `.gitignore`d `apps/api/data/application_assistant/resume_reviews/` or conversation scratch.
- **Never invent skills or metrics** under `win` suggestions — surface only truthful experience already grounded in the candidate's corpus.
- **Serve strictly on loopback (`127.0.0.1`)** without external CDN requests.
