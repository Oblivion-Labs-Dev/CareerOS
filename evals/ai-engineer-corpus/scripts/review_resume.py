#!/usr/bin/env python3
"""Reusable Staff/Senior AI Engineer Resume Reviewer powered by the CareerOS JD Corpus."""

from __future__ import annotations

import argparse
import html
import json
import re
import statistics
from pathlib import Path

FRONTIER_COMPANIES = (
    "anthropic",
    "openai",
    "deepmind",
    "xai",
    "google",
    "meta",
    "amazon",
    "microsoft",
    "nvidia",
    "databricks",
    "snowflake",
    "scale",
    "doordash",
    "plaid",
)

# Skills that are often already done by senior engineers (or adjacent to existing skills)
# and should be audited for wording/surfacing before treating as a missing capability.
SURFACING_CANDIDATE_IDS = {
    "system_design",
    "distributed_systems",
    "apis_grpc_rest",
    "sql",
    "databases_postgres",
    "cicd_testing",
    "production_reliability_sla",
    "design_docs_rfcs",
    "cross_functional_alignment",
    "mentoring_tech_lead",
    "security_governance_compliance",
    "model_routing_cost",
    "vector_databases",
    "structured_outputs",
    "hallucination_groundedness",
    "tool_use_function_calling",
    "prompt_context_eng",
    "e2e_ownership",
    "scale_enterprise",
    "business_revenue_impact",
    "microservices",
    "concurrency_async",
}


def extract_resume_text(path: Path) -> dict:
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        import pymupdf

        doc = pymupdf.open(str(path))
        pages = []
        for idx, page in enumerate(doc, 1):
            txt = page.get_text("text") or ""
            blocks = page.get_text("blocks") or []
            max_y = max((b[3] for b in blocks), default=0.0)
            page_h = float(page.rect.height) if page.rect.height else 792.0
            pages.append({
                "page": idx,
                "chars": len(txt.strip()),
                "lines": len([ln for ln in txt.splitlines() if ln.strip()]),
                "height_fill_pct": round((max_y / page_h) * 100, 1) if max_y else 0.0,
                "text": txt,
            })
        full_text = "\n\n".join(p["text"] for p in pages)
        return {"format": "pdf", "page_count": len(pages), "pages": pages, "text": full_text}

    raw = path.read_text(encoding="utf-8", errors="replace")
    if suffix in {".html", ".htm"}:
        cleaned = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S | re.I)
        cleaned = re.sub(r"<[^>]+>", "\n", cleaned)
        cleaned = html.unescape(cleaned)
        cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    else:
        cleaned = raw
    return {
        "format": suffix.lstrip(".") or "txt",
        "page_count": 1,
        "pages": [{"page": 1, "chars": len(cleaned.strip()), "lines": len(cleaned.splitlines()), "height_fill_pct": 100.0, "text": cleaned}],
        "text": cleaned,
    }


def compile_skills(rubric: dict) -> dict[str, dict]:
    compiled = {}
    for sid, sk in rubric["skills"].items():
        compiled[sid] = {
            **sk,
            "_regexes": [re.compile(pat, re.I) for pat in sk["patterns"]],
        }
    return compiled


def detect_skills(text: str, compiled_skills: dict[str, dict]) -> set[str]:
    found = set()
    for sid, sk in compiled_skills.items():
        if any(rx.search(text) for rx in sk["_regexes"]):
            found.add(sid)
    return found


def jd_skill_weights(jd: dict, compiled_skills: dict[str, dict]) -> dict[str, float]:
    """Compute per-JD skill weights: skills in title or required lines weigh more."""
    title = jd.get("title") or ""
    desc = jd.get("description") or ""
    full = f"{title}\n{desc}"
    # Identify required/qualifications block heuristically for slightly higher weight
    req_match = re.search(
        r"(?:requirements|qualifications|what you bring|must have|you have|required skills)(.*)",
        desc,
        re.I | re.S,
    )
    req_text = req_match.group(1)[:3500] if req_match else ""
    weights = {}
    for sid, sk in compiled_skills.items():
        in_full = any(rx.search(full) for rx in sk["_regexes"])
        if not in_full:
            continue
        base = max(1.0, float(sk.get("weight", 1.0)))
        mult = 1.0
        if any(rx.search(title) for rx in sk["_regexes"]):
            mult = 1.5
        elif req_text and any(rx.search(req_text) for rx in sk["_regexes"]):
            mult = 1.2
        weights[sid] = round(base * mult, 3)
    return weights


def score_jd_set(
    resume_skills: set[str],
    jds: list[dict],
    jd_weights_map: dict[str, dict[str, float]],
) -> dict:
    per_jd = []
    for jd in jds:
        wmap = jd_weights_map[jd["id"]]
        if not wmap:
            continue
        total_w = sum(wmap.values())
        matched_ids = [sid for sid in wmap if sid in resume_skills]
        missing_ids = [sid for sid in wmap if sid not in resume_skills]
        matched_w = sum(wmap[sid] for sid in matched_ids)
        pct = round((matched_w / total_w) * 100, 1)
        per_jd.append({
            "id": jd["id"],
            "company": jd.get("company", ""),
            "title": jd.get("title", ""),
            "tier": jd.get("tier", ""),
            "tracks": jd.get("tracks", []),
            "location": jd.get("location", ""),
            "applicationUrl": jd.get("applicationUrl", ""),
            "match_pct": pct,
            "matched_count": len(matched_ids),
            "total_skills": len(wmap),
            "matched_ids": matched_ids,
            "missing_ids": sorted(missing_ids, key=lambda x: -wmap[x]),
        })

    scores = sorted(r["match_pct"] for r in per_jd)
    n = len(scores)
    if n == 0:
        return {"count": 0, "results": []}

    def pct_ge(thresh: float) -> tuple[int, float]:
        c = sum(1 for s in scores if s >= thresh)
        return c, round((c / n) * 100, 1)

    ge70_c, ge70_p = pct_ge(70.0)
    ge80_c, ge80_p = pct_ge(80.0)
    ge90_c, ge90_p = pct_ge(90.0)
    eq100_c, eq100_p = pct_ge(100.0)
    return {
        "count": n,
        "avg_match_pct": round(sum(scores) / n, 1),
        "median_match_pct": round(statistics.median(scores), 1),
        "p75_match_pct": round(scores[int(0.75 * (n - 1))], 1),
        "p90_match_pct": round(scores[int(0.90 * (n - 1))], 1),
        "max_match_pct": scores[-1],
        "ge_70": {"count": ge70_c, "pct": ge70_p},
        "ge_80": {"count": ge80_c, "pct": ge80_p},
        "ge_90": {"count": ge90_c, "pct": ge90_p},
        "eq_100": {"count": eq100_c, "pct": eq100_p},
        "results": per_jd,
    }


def rubric_coverage_score(
    resume_skills: set[str],
    rubric: dict,
    slice_name: str,
) -> dict:
    total_w = 0.0
    matched_w = 0.0
    pillar_scores = []
    for pillar in rubric["pillars"]:
        pw_total = 0.0
        pw_matched = 0.0
        matched_labels = []
        missing_top = []
        for sid in pillar["skill_ids"]:
            sk = rubric["skills"][sid]
            w = float(sk["slices"][slice_name]["pct"])
            pw_total += w
            if sid in resume_skills:
                pw_matched += w
                matched_labels.append(sk["label"])
            else:
                missing_top.append((w, sk["label"], sid))
        total_w += pw_total
        matched_w += pw_matched
        missing_top.sort(reverse=True)
        pillar_scores.append({
            "pillar_id": pillar["id"],
            "pillar_name": pillar["name"],
            "score_pct": round((pw_matched / pw_total) * 100, 1) if pw_total else 0.0,
            "matched_count": len(matched_labels),
            "total_count": len(pillar["skill_ids"]),
            "top_missing": [
                {"id": sid, "label": lbl, "slice_pct": w}
                for w, lbl, sid in missing_top[:4] if w > 0
            ],
        })
    overall = round((matched_w / total_w) * 100, 1) if total_w else 0.0
    return {"overall_rubric_pct": overall, "pillars": pillar_scores}


def simulate_marginal_gains(
    resume_skills: set[str],
    jds: list[dict],
    jd_weights_map: dict[str, dict[str, float]],
    compiled_skills: dict[str, dict],
) -> list[dict]:
    """Compute exact avg match % lift and >=90% JD count lift if each missing skill is added."""
    base = score_jd_set(resume_skills, jds, jd_weights_map)
    base_avg = base["avg_match_pct"]
    base_ge80 = base["ge_80"]["count"]
    base_ge90 = base["ge_90"]["count"]
    base_100 = base["eq_100"]["count"]
    total_jds = base["count"]
    if total_jds == 0:
        return []

    missing_ids = [sid for sid in compiled_skills if sid not in resume_skills]
    gains = []
    for sid in missing_ids:
        demanded_in = sum(1 for j in jds if sid in jd_weights_map[j["id"]])
        if demanded_in == 0:
            continue
        sim = score_jd_set(resume_skills | {sid}, jds, jd_weights_map)
        avg_lift = round(sim["avg_match_pct"] - base_avg, 2)
        gains.append({
            "id": sid,
            "label": compiled_skills[sid]["label"],
            "pillar": compiled_skills[sid]["pillar_name"],
            "lane": compiled_skills[sid]["lane"],
            "category": classify_gap_category(sid, compiled_skills[sid]["lane"], resume_skills),
            "demanded_in_jds": demanded_in,
            "demanded_pct": round((demanded_in / total_jds) * 100, 1),
            "avg_match_lift_pct": avg_lift,
            "ge_80_gain": sim["ge_80"]["count"] - base_ge80,
            "ge_90_gain": sim["ge_90"]["count"] - base_ge90,
            "eq_100_gain": sim["eq_100"]["count"] - base_100,
        })
    gains.sort(key=lambda x: (-x["avg_match_lift_pct"], -x["demanded_in_jds"]))
    return gains


def classify_gap_category(sid: str, lane: str, resume_skills: set[str]) -> str:
    if sid in SURFACING_CANDIDATE_IDS:
        return "quick_win_surface_or_verify"
    if lane in {"infra", "post_training"} and sid not in {"inference_optimization"}:
        return "track_specific_infra_or_posttrain"
    if lane == "systems" and sid in {"go_golang", "java"}:
        return "track_specific_systems_lang"
    return "high_roi_skill_to_build"


def simulate_cumulative_path(
    resume_skills: set[str],
    jds: list[dict],
    jd_weights_map: dict[str, dict[str, float]],
    ranked_ids: list[str],
    compiled_skills: dict[str, dict],
    steps: int = 12,
) -> list[dict]:
    """Greedy cumulative simulation showing match % progression as top skills are added."""
    current = set(resume_skills)
    remaining = [sid for sid in ranked_ids if sid not in current]
    path = []
    base = score_jd_set(current, jds, jd_weights_map)
    path.append({
        "step": 0,
        "added_skill": "(Baseline)",
        "avg_match_pct": base["avg_match_pct"],
        "ge_80_pct": base["ge_80"]["pct"],
        "ge_90_pct": base["ge_90"]["pct"],
        "eq_100_count": base["eq_100"]["count"],
    })
    for step_idx in range(1, min(steps, len(remaining)) + 1):
        best_sid = None
        best_score = -1.0
        best_res = None
        for sid in remaining:
            res = score_jd_set(current | {sid}, jds, jd_weights_map)
            if res["avg_match_pct"] > best_score:
                best_score = res["avg_match_pct"]
                best_sid = sid
                best_res = res
        if best_sid is None or best_res is None:
            break
        current.add(best_sid)
        remaining.remove(best_sid)
        path.append({
            "step": step_idx,
            "added_skill": compiled_skills[best_sid]["label"],
            "added_id": best_sid,
            "avg_match_pct": best_res["avg_match_pct"],
            "ge_80_pct": best_res["ge_80"]["pct"],
            "ge_90_pct": best_res["ge_90"]["pct"],
            "eq_100_count": best_res["eq_100"]["count"],
        })
    return path


def hygiene_audit(parsed_resume: dict) -> list[dict]:
    findings = []
    pages = parsed_resume["pages"]
    page_count = parsed_resume["page_count"]
    text = parsed_resume["text"]

    if page_count >= 2:
        p1_chars = max(1, pages[0]["chars"])
        p2_chars = pages[1]["chars"]
        ratio = p2_chars / p1_chars
        if ratio < 0.35:
            findings.append({
                "severity": "HIGH",
                "check": "Page-2 Spill",
                "detail": f"Page 2 has only {p2_chars} chars ({pages[1]['height_fill_pct']}% page height, {ratio:.0%} of Page 1). Tighten spacing/older bullets to fit cleanly on 1 page.",
            })
        if re.search(r"\bTECHNICAL SKILLS\b|\bSKILLS\b", pages[1]["text"], re.I):
            findings.append({
                "severity": "HIGH",
                "check": "Skills Buried on Page 2",
                "detail": "The Skills section appears on Page 2, where recruiters miss it in a 6-second scan.",
            })

    # Mixed month abbreviations (e.g. Sept vs Sep)
    if re.search(r"\bSept\b", text) and re.search(r"\bSep\b", text):
        findings.append({
            "severity": "LOW",
            "check": "Inconsistent Date Format",
            "detail": "Mixes 'Sept' and 'Sep' — standardize all month abbreviations.",
        })

    # Check degree duration > 5 years
    deg_matches = re.findall(
        r"(B\.?E\.?|B\.?S\.?|B\.?Tech|Bachelor)[^\n]*?((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})",
        text,
        re.I,
    )
    for deg, y1, y2 in deg_matches:
        span = int(y2) - int(y1)
        if span >= 5:
            findings.append({
                "severity": "MEDIUM",
                "check": "Unusual Degree Span",
                "detail": f"Undergraduate degree '{deg}' shows {y1}–{y2} ({span} years). Verify if this is a typo.",
            })

    # Over-stuffed bullets (>= 5 distinct numeric tokens in a single bullet)
    stuffed = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith(("•", "-", "*")) and len(line) > 40:
            nums = re.findall(r"(?:\$?\d+(?:\.\d+)?[%+MKk]?)", line)
            if len(nums) >= 6:
                stuffed.append(line[:110] + "...")
    if stuffed:
        findings.append({
            "severity": "MEDIUM",
            "check": "Metric-Stuffed Bullets",
            "detail": f"{len(stuffed)} bullet(s) pack 6+ numbers in one bullet; keeping 1–2 strongest numbers improves credibility and scannability.",
        })

    # PMP / non-engineering cert noise inside Technical Skills
    if re.search(r"\bPMP\b", text):
        findings.append({
            "severity": "LOW",
            "check": "PM Cert in Technical Skills",
            "detail": "'PMP Certified' appears in Skills — for Senior/Staff AI Engineer roles, drop or move out of Technical Skills.",
        })

    # Underscore divider artifacts
    if re.search(r"_{10,}", text):
        findings.append({
            "severity": "LOW",
            "check": "Text Underscore Dividers",
            "detail": "Contains long '____' underscore lines; replace with true horizontal CSS/border rules.",
        })

    if not findings:
        findings.append({
            "severity": "OK",
            "check": "Layout & Hygiene",
            "detail": "No major formatting or hygiene red flags detected.",
        })
    return findings


def render_markdown_report(
    resume_path: Path,
    parsed: dict,
    tier_name: str,
    rubric_cov_primary: dict,
    rubric_cov_applied: dict,
    score_primary: dict,
    score_applied: dict,
    score_frontier: dict,
    gaps_primary: list[dict],
    gaps_applied: list[dict],
    cum_path_primary: list[dict],
    cum_path_applied: list[dict],
    hygiene: list[dict],
    matched_skills: list[str],
    rubric: dict,
) -> str:
    lines = [
        f"# AI Engineer Match Report — `{resume_path.name}`",
        "",
        f"- **Resume File:** `{resume_path}` ({parsed['format'].upper()}, {parsed['page_count']} page(s))",
        f"- **Primary Benchmark:** `{tier_name}` ({score_primary['count']} unique Staff/Senior/Principal/Lead AI JDs)",
        f"- **Applied/Agentic AI Track:** `tier1_agentic_applied` ({score_applied['count']} unique JDs)",
        f"- **Frontier / Big Tech Slice:** `frontier_top_tier` ({score_frontier['count']} unique JDs)",
        "",
        "## 1. Score Summary",
        "",
        "| Benchmark Slice | JDs | Avg JD Match | Median | P75 | JDs >= 80% | JDs >= 90% | JDs = 100% | Weighted Rubric |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
        f"| **All Tier 1 Staff/Senior AI** | {score_primary['count']} | **{score_primary['avg_match_pct']}%** | {score_primary['median_match_pct']}% | {score_primary['p75_match_pct']}% | {score_primary['ge_80']['count']} ({score_primary['ge_80']['pct']}%) | {score_primary['ge_90']['count']} ({score_primary['ge_90']['pct']}%) | {score_primary['eq_100']['count']} | {rubric_cov_primary['overall_rubric_pct']}% |",
        f"| **Applied & Agentic AI Track** | {score_applied['count']} | **{score_applied['avg_match_pct']}%** | {score_applied['median_match_pct']}% | {score_applied['p75_match_pct']}% | {score_applied['ge_80']['count']} ({score_applied['ge_80']['pct']}%) | {score_applied['ge_90']['count']} ({score_applied['ge_90']['pct']}%) | {score_applied['eq_100']['count']} | {rubric_cov_applied['overall_rubric_pct']}% |",
        f"| **Frontier & Big Tech** | {score_frontier['count']} | **{score_frontier['avg_match_pct']}%** | {score_frontier['median_match_pct']}% | {score_frontier['p75_match_pct']}% | {score_frontier['ge_80']['count']} ({score_frontier['ge_80']['pct']}%) | {score_frontier['ge_90']['count']} ({score_frontier['ge_90']['pct']}%) | {score_frontier['eq_100']['count']} | — |",
        "",
        "## 2. Pillar Coverage (Weighted Against Tier 1 Staff/Senior AI)",
        "",
        "| Pillar | Coverage | Matched / Total | Top Missing Signals (Tier 1 Prevalence) |",
        "|---|---:|---:|---|",
    ]
    for p in rubric_cov_primary["pillars"]:
        miss_str = ", ".join(f"{m['label']} ({m['slice_pct']}%)" for m in p["top_missing"][:3]) or "—"
        lines.append(
            f"| {p['pillar_name']} | **{p['score_pct']}%** | {p['matched_count']} / {p['total_count']} | {miss_str} |"
        )

    lines.extend([
        "",
        "## 3. Resume Hygiene & Presentation Checks",
        "",
    ])
    for h in hygiene:
        lines.append(f"- **[{h['severity']}] {h['check']}:** {h['detail']}")

    lines.extend([
        "",
        "## 4. Path to 100% Match — Top Marginal-Lift Gaps (Applied & Agentic AI Track)",
        "",
        f"Each row shows the **exact average match lift** across the {score_applied['count']} Applied/Agentic Staff & Senior AI JDs if that skill is credibly evidenced:",
        "",
        "| Priority | Missing Skill / Signal | Category | Asked in Applied AI JDs | Avg Match Lift | New >=90% JDs |",
        "|---:|---|---|---:|---:|---:|",
    ])
    for idx, g in enumerate(gaps_applied[:18], 1):
        lines.append(
            f"| {idx} | {g['label']} | `{g['category']}` | {g['demanded_pct']}% ({g['demanded_in_jds']}) | **+{g['avg_match_lift_pct']}%** | +{g['ge_90_gain']} |"
        )

    lines.extend([
        "",
        "## 5. Cumulative Climb Toward 95–100% Match (Applied & Agentic AI Track)",
        "",
        "| Step | Skill Added | Avg Match % | JDs >= 80% | JDs >= 90% | JDs = 100% |",
        "|---:|---|---:|---:|---:|---:|",
    ])
    for row in cum_path_applied:
        lines.append(
            f"| {row['step']} | {row['added_skill']} | **{row['avg_match_pct']}%** | {row['ge_80_pct']}% | {row['ge_90_pct']}% | {row['eq_100_count']} |"
        )

    lines.extend([
        "",
        "## 6. Top Marginal-Lift Gaps Across ALL Tier 1 Staff/Senior AI (Including Infra & Post-Training)",
        "",
        "| Priority | Missing Skill / Signal | Category | Asked in Tier 1 JDs | Avg Match Lift |",
        "|---:|---|---|---:|---:|",
    ])
    for idx, g in enumerate(gaps_primary[:15], 1):
        lines.append(
            f"| {idx} | {g['label']} | `{g['category']}` | {g['demanded_pct']}% ({g['demanded_in_jds']}) | **+{g['avg_match_lift_pct']}%** |"
        )

    lines.extend([
        "",
        "## 7. Top 15 Highest-Matching Staff/Senior AI JDs Right Now",
        "",
        "| Match % | Company | Role | Missing Signals |",
        "|---:|---|---|---|",
    ])
    top_matches = sorted(score_primary["results"], key=lambda r: (-r["match_pct"], -r["matched_count"]))[:15]
    for r in top_matches:
        miss = ", ".join(rubric["skills"][sid]["label"] for sid in r["missing_ids"][:4]) or "100% match!"
        lines.append(f"| **{r['match_pct']}%** | {r['company']} | {r['title']} | {miss} |")

    lines.extend([
        "",
        "## 8. Frontier & Big Tech Benchmark JDs (Anthropic, OpenAI, Google, Amazon, Microsoft, NVIDIA, Databricks, Snowflake)",
        "",
        "| Match % | Company | Role | Top Missing Signals |",
        "|---:|---|---|---|",
    ])
    frontier_tier1 = [
        r for r in score_frontier["results"]
        if r["tier"] == "tier1_staff_senior_ai" or any(k in r["company"].lower() for k in ("anthropic", "openai", "deepmind", "xai"))
    ]
    frontier_tier1.sort(key=lambda r: (-r["match_pct"], r["company"]))
    for r in frontier_tier1[:18]:
        miss = ", ".join(rubric["skills"][sid]["label"] for sid in r["missing_ids"][:4]) or "100% match!"
        lines.append(f"| **{r['match_pct']}%** | {r['company']} | {r['title']} | {miss} |")

    lines.extend([
        "",
        f"## 9. Evidenced Skills Detected on Resume ({len(matched_skills)} / {len(rubric['skills'])})",
        "",
        ", ".join(rubric["skills"][sid]["label"] for sid in sorted(matched_skills)),
        "",
    ])
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Review any resume against the CareerOS AI Engineer JD corpus.")
    parser.add_argument("--resume", required=True, type=Path, help="Path to resume (.pdf, .txt, .md, .html)")
    parser.add_argument(
        "--corpus",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "corpus" / "ai_engineer_jds.jsonl",
    )
    parser.add_argument(
        "--rubric",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "corpus" / "ai_engineer_rubric.json",
    )
    parser.add_argument(
        "--tier",
        default="tier1_staff_senior_ai",
        choices=["tier1_staff_senior_ai", "tier1_agentic_applied", "frontier_top_tier", "all_corpus"],
    )
    parser.add_argument(
        "--track",
        default="all",
        choices=["all", "agentic_llm", "ai_infra_inference", "search_ranking_recsys", "post_training_ml", "ai_platform_security"],
    )
    parser.add_argument("--out", type=Path, help="Optional output markdown report path")
    parser.add_argument("--json-out", type=Path, help="Optional output JSON report path")
    args = parser.parse_args()

    rubric = json.loads(args.rubric.read_text(encoding="utf-8"))
    compiled_skills = compile_skills(rubric)

    jds = []
    with args.corpus.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                jds.append(json.loads(line))

    if args.track != "all":
        jds = [j for j in jds if args.track in j.get("tracks", [])]

    jd_weights_map = {j["id"]: jd_skill_weights(j, compiled_skills) for j in jds}

    jds_tier1 = [j for j in jds if j["tier"] == "tier1_staff_senior_ai"]
    jds_applied = [
        j for j in jds_tier1
        if ("agentic_llm" in j.get("tracks", []) or "search_ranking_recsys" in j.get("tracks", []))
    ]
    jds_frontier = [
        j for j in jds if any(fc in (j.get("company") or "").lower() for fc in FRONTIER_COMPANIES)
    ]

    slice_map = {
        "tier1_staff_senior_ai": jds_tier1,
        "tier1_agentic_applied": jds_applied,
        "frontier_top_tier": jds_frontier,
        "all_corpus": jds,
    }
    primary_jds = slice_map[args.tier]

    parsed = extract_resume_text(args.resume)
    resume_skills = detect_skills(parsed["text"], compiled_skills)

    rubric_cov_primary = rubric_coverage_score(resume_skills, rubric, args.tier)
    rubric_cov_applied = rubric_coverage_score(resume_skills, rubric, "tier1_agentic_applied")

    score_primary = score_jd_set(resume_skills, primary_jds, jd_weights_map)
    score_applied = score_jd_set(resume_skills, jds_applied, jd_weights_map)
    score_frontier = score_jd_set(resume_skills, jds_frontier, jd_weights_map)

    gaps_primary = simulate_marginal_gains(resume_skills, primary_jds, jd_weights_map, compiled_skills)
    gaps_applied = simulate_marginal_gains(resume_skills, jds_applied, jd_weights_map, compiled_skills)

    cum_path_primary = simulate_cumulative_path(
        resume_skills,
        primary_jds,
        jd_weights_map,
        [g["id"] for g in gaps_primary[:18]],
        compiled_skills,
        steps=10,
    )
    cum_path_applied = simulate_cumulative_path(
        resume_skills,
        jds_applied,
        jd_weights_map,
        [g["id"] for g in gaps_applied[:18]],
        compiled_skills,
        steps=10,
    )
    hygiene = hygiene_audit(parsed)

    md_report = render_markdown_report(
        args.resume,
        parsed,
        args.tier,
        rubric_cov_primary,
        rubric_cov_applied,
        score_primary,
        score_applied,
        score_frontier,
        gaps_primary,
        gaps_applied,
        cum_path_primary,
        cum_path_applied,
        hygiene,
        sorted(resume_skills),
        rubric,
    )

    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(md_report, encoding="utf-8")

    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "resume": str(args.resume),
            "page_count": parsed["page_count"],
            "pages_meta": [{k: v for k, v in p.items() if k != "text"} for p in parsed["pages"]],
            "tier": args.tier,
            "track": args.track,
            "matched_skills": sorted(resume_skills),
            "rubric_coverage_primary": rubric_cov_primary,
            "rubric_coverage_applied": rubric_cov_applied,
            "score_primary": {k: v for k, v in score_primary.items() if k != "results"},
            "score_applied": {k: v for k, v in score_applied.items() if k != "results"},
            "score_frontier": {k: v for k, v in score_frontier.items() if k != "results"},
            "top_gaps_primary": gaps_primary[:25],
            "top_gaps_applied": gaps_applied[:25],
            "cumulative_path_primary": cum_path_primary,
            "cumulative_path_applied": cum_path_applied,
            "hygiene": hygiene,
            "top_15_matches": sorted(score_primary["results"], key=lambda r: -r["match_pct"])[:15],
        }
        args.json_out.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"Reviewed: {args.resume.name} ({parsed['page_count']} page(s), {len(resume_skills)}/{len(compiled_skills)} rubric skills)")
    print(f"  {args.tier} ({score_primary['count']} JDs): Avg Match = {score_primary['avg_match_pct']}% | Median = {score_primary['median_match_pct']}% | >=80%: {score_primary['ge_80']['count']} ({score_primary['ge_80']['pct']}%) | >=90%: {score_primary['ge_90']['count']}")
    print(f"  Applied/Agentic AI ({score_applied['count']} JDs): Avg Match = {score_applied['avg_match_pct']}% | Median = {score_applied['median_match_pct']}% | >=80%: {score_applied['ge_80']['count']} ({score_applied['ge_80']['pct']}%) | >=90%: {score_applied['ge_90']['count']}")
    print(f"  Frontier/BigTech ({score_frontier['count']} JDs): Avg Match = {score_frontier['avg_match_pct']}%")
    if args.out:
        print(f"  Markdown report -> {args.out}")
    if args.json_out:
        print(f"  JSON report     -> {args.json_out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
