# AI Engineer JD Corpus & Resume Reviewer

Standalone benchmark corpus and deterministic resume reviewer built from **539 unique AI Engineer job descriptions** (including **249 Staff/Senior/Principal/Lead AI Engineer** JDs and **216 Applied/Agentic AI** JDs) extracted read-only from CareerOS.

## Structure
- `corpus/ai_engineer_jds.jsonl` — Deduplicated, tiered, and track-tagged AI Engineer JDs (gitignored; regenerate via `extract_careeros_ai_jds.py`).
- `corpus/manifest.json` — Extraction stats, tier/track breakdown, and top companies.
- `corpus/ai_engineer_rubric.json` — 71-skill weighted taxonomy across 8 pillars.
- `corpus/CORPUS_INSIGHTS.md` — Market prevalence rankings across Tier 1, Applied/Agentic, and Frontier/Big Tech JDs.
- `scripts/extract_careeros_ai_jds.py` — Read-only refresh from CareerOS (`sutra-oracle`).
- `scripts/build_corpus_taxonomy.py` — Rebuilds rubric weights and `CORPUS_INSIGHTS.md`.
- `scripts/review_resume.py` — Scores any `.pdf`, `.txt`, `.md`, or `.html` resume against the corpus and outputs a "Path to 100% Match" report.
- `templates/` — Fictional Gold-Standard reference template (`Gold_Standard_AI_Engineer_Reference_Resume.html` / `.pdf`).
- `reports/` — Gitignored local directory for candidate evaluation reports (never commit personal resumes or reports).

## Usage

Review any resume against all Staff/Senior AI Engineer JDs:
```bash
python evals/ai-engineer-corpus/scripts/review_resume.py --resume "<path_to_resume.pdf>" --out "evals/ai-engineer-corpus/reports/<name>_report.md"
```

Filter to a specific track (`agentic_llm`, `ai_infra_inference`, `search_ranking_recsys`, `post_training_ml`, `ai_platform_security`) or slice (`tier1_staff_senior_ai`, `tier1_agentic_applied`, `frontier_top_tier`, `all_corpus`):
```bash
python evals/ai-engineer-corpus/scripts/review_resume.py --resume "<path_to_resume.pdf>" --tier tier1_agentic_applied --track agentic_llm
```

Refresh corpus from CareerOS (read-only over SSH):
```bash
python evals/ai-engineer-corpus/scripts/extract_careeros_ai_jds.py
python evals/ai-engineer-corpus/scripts/build_corpus_taxonomy.py
```
