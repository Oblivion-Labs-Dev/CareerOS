#!/usr/bin/env python3
"""Extract, deduplicate, tier, and tag Staff/Senior & AI Engineer JDs from CareerOS.

Reads strictly read-only from sutra-oracle's SQLite database over SSH stdout
without writing temporary files to the remote VM.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path


REMOTE_EXTRACT_SCRIPT = r'''
import hashlib
import json
import re
import sqlite3
import sys
from collections import defaultdict

DB_URI = "file:/home/ubuntu/CareerOS/apps/api/data/career_os.db?mode=ro"
conn = sqlite3.connect(DB_URI, uri=True, timeout=15.0)
c = conn.cursor()

# Optional enrichment from aa_autopilot_job keyed by jobId (optional CareerOS autopilot metadata)
autopilot_by_job = {}
for _, raw in c.execute("SELECT id, payload FROM entities WHERE entity_type='aa_autopilot_job'"):
    try:
        ap = json.loads(raw)
    except Exception:
        continue
    jid = ap.get("jobId")
    if not jid:
        continue
    prev = autopilot_by_job.get(jid)
    if prev is None or (ap.get("updatedAt") or "") > (prev.get("updatedAt") or ""):
        autopilot_by_job[jid] = {
            "matchScore": ap.get("matchScore"),
            "keyMatchingSkills": ap.get("keyMatchingSkills") or [],
            "missingSkills": ap.get("missingSkills") or [],
            "status": ap.get("status"),
            "matchMethod": ap.get("matchMethod"),
            "updatedAt": ap.get("updatedAt"),
        }

seniority_re = re.compile(
    r"\b(staff|senior|sr\.?|principal|lead|distinguished|architect|head|l5|l6|l7|ic4|ic5|ic6|iii|iv|v)\b",
    re.I,
)
ai_title_re = re.compile(
    r"(\bai\b|\bml\b|\bllm\b|\bgenai\b|\bgen ai\b|artificial intelligence|machine learning|agentic|"
    r"generative ai|applied ai|applied scientist|deep learning|nlp|rag\b|foundation model|"
    r"post[- ]training|inference|mlops|ai/ml|ml/ai)",
    re.I,
)
eng_re = re.compile(
    r"\b(engineer|engineering|developer|scientist|architect|swe|sde|mle|researcher|mts|member of technical staff)\b",
    re.I,
)
exclude_re = re.compile(
    r"\b(sales|account executive|recruiter|marketing|product manager|program manager|project manager|"
    r"tpm|designer|counsel|legal|finance|hr|people|customer success|solutions consultant|"
    r"intern\b|internship|new grad|entry level|junior|ai trainer|data annotation|data annotator)\b",
    re.I,
)
genai_desc_re = re.compile(
    r"\b(llm|llms|agentic|rag\b|retrieval[- ]augmented|langchain|langgraph|mcp\b|"
    r"model context protocol|bedrock|openai|anthropic|claude|fine[- ]tuning|lora|rlhf|"
    r"evals|llm evaluation|vector database|embeddings|prompt engineering|ai agent|"
    r"multi[- ]agent|vllm|sglang|inference|guardrails)\b",
    re.I,
)
mts_re = re.compile(r"\b(member of technical staff|mts)\b", re.I)


def assign_tracks(title: str, desc: str) -> list[str]:
    text = f"{title}\n{desc}".lower()
    tracks = []
    if re.search(
        r"\b(agentic|ai agent|multi[- ]agent|llm|llms|rag\b|langchain|langgraph|mcp\b|"
        r"prompt engineering|generative ai|genai|gen ai|applied ai|copilot|claude|openai|bedrock)\b",
        text,
    ):
        tracks.append("agentic_llm")
    if re.search(
        r"\b(inference|vllm|sglang|tensorrt|triton|cuda|gpu|ml infrastructure|ai infrastructure|"
        r"model serving|quantization|serving latency|throughput|distributed training|ray\b)\b",
        text,
    ):
        tracks.append("ai_infra_inference")
    if re.search(
        r"\b(search|ranking|rerank|cross[- ]encoder|learning[- ]to[- ]rank|lambdamart|"
        r"recommendation|recsys|personalization|information retrieval|hybrid search|vector search|elasticsearch|opensearch)\b",
        text,
    ):
        tracks.append("search_ranking_recsys")
    if re.search(
        r"\b(post[- ]training|rlhf|dpo\b|grpo\b|fine[- ]tuning|lora\b|peft|pre[- ]training|"
        r"alignment|synthetic data|reward model|applied scientist)\b",
        text,
    ):
        tracks.append("post_training_ml")
    if re.search(
        r"\b(ai security|trust|safety|guardrails|red[- ]team|governance|compliance|"
        r"purview|entra|sentinel|dlp|ai platform|developer platform|mlops)\b",
        text,
    ):
        tracks.append("ai_platform_security")
    if not tracks:
        tracks.append("agentic_llm")
    return tracks


raw_total = 0
with_desc = 0
grouped = {}
dup_count = 0

for eid, raw in c.execute("SELECT id, payload FROM entities WHERE entity_type='aa_discovered_job'"):
    raw_total += 1
    try:
        p = json.loads(raw)
    except Exception:
        continue
    desc = (p.get("description") or "").strip()
    if len(desc) < 200:
        continue
    with_desc += 1

    title = re.sub(r"\s+", " ", (p.get("title") or "").strip())
    company = re.sub(r"\s+", " ", (p.get("company") or "").strip())
    if not title or exclude_re.search(title) or not eng_re.search(title):
        continue

    is_ai_title = bool(ai_title_re.search(title))
    is_senior = bool(seniority_re.search(title))
    is_mts = bool(mts_re.search(title))
    genai_hits = len(set(m.lower() for m in genai_desc_re.findall(desc)))

    if is_ai_title and is_senior:
        tier = "tier1_staff_senior_ai"
    elif (is_ai_title or is_mts) and (genai_hits >= 2 or is_ai_title):
        tier = "tier2_unleveled_ai_mts"
    elif is_senior and genai_hits >= 3:
        tier = "tier3_senior_swe_genai"
    else:
        continue

    norm_desc_head = re.sub(r"\s+", " ", desc[:1500].lower())
    dhash = hashlib.md5(norm_desc_head.encode("utf-8")).hexdigest()
    dedup_key = (company.lower(), title.lower(), dhash)

    loc = (p.get("location") or "").strip()
    updated = p.get("updatedAt") or p.get("createdAt") or p.get("datePosted") or ""
    chash = p.get("contentHash") or dhash
    job_id = p.get("id") or eid

    record = {
        "id": job_id,
        "company": company,
        "title": title,
        "tier": tier,
        "tracks": assign_tracks(title, desc),
        "location": loc,
        "workplaceType": p.get("workplaceType") or "",
        "applicationUrl": p.get("applicationUrl") or p.get("listingUrl") or "",
        "sourceProvider": p.get("sourceProvider") or "",
        "datePosted": p.get("datePosted") or "",
        "updatedAt": updated,
        "contentHash": chash,
        "descHash": dhash,
        "description": desc,
        "careeros_autopilot_meta": autopilot_by_job.get(job_id),
    }

    if dedup_key not in grouped:
        record["locations_seen"] = [loc] if loc else []
        record["content_hashes_seen"] = [chash]
        record["duplicate_count"] = 1
        grouped[dedup_key] = record
    else:
        dup_count += 1
        existing = grouped[dedup_key]
        existing["duplicate_count"] += 1
        if loc and loc not in existing["locations_seen"]:
            existing["locations_seen"].append(loc)
        if chash and chash not in existing["content_hashes_seen"]:
            existing["content_hashes_seen"].append(chash)
        if updated > (existing.get("updatedAt") or ""):
            locs = existing["locations_seen"]
            chashes = existing["content_hashes_seen"]
            dcnt = existing["duplicate_count"]
            record["locations_seen"] = locs
            record["content_hashes_seen"] = chashes
            record["duplicate_count"] = dcnt
            grouped[dedup_key] = record

records = sorted(
    grouped.values(),
    key=lambda r: (r["tier"], r["company"].lower(), r["title"].lower()),
)

sys.stdout.write(json.dumps({
    "raw_total": raw_total,
    "with_desc": with_desc,
    "duplicates_collapsed": dup_count,
    "records": records,
}, ensure_ascii=False))
'''


def main() -> int:
    parser = argparse.ArgumentParser(description="Pull AI Engineer JDs from CareerOS Oracle DB.")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "corpus",
        help="Output directory for ai_engineer_jds.jsonl and manifest.json",
    )
    parser.add_argument("--ssh-host", default="sutra-oracle", help="SSH host alias")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    jsonl_path = args.out_dir / "ai_engineer_jds.jsonl"
    manifest_path = args.out_dir / "manifest.json"

    proc = subprocess.run(
        ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", args.ssh_host, "python3 -"],
        input=REMOTE_EXTRACT_SCRIPT,
        text=True,
        capture_output=True,
        encoding="utf-8",
        check=False,
    )
    if proc.returncode != 0:
        sys.stderr.write(f"SSH extraction failed (code={proc.returncode}):\n{proc.stderr}\n")
        return 1

    payload = json.loads(proc.stdout)
    records = payload["records"]

    with jsonl_path.open("w", encoding="utf-8", newline="\n") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    tier_counts = Counter(r["tier"] for r in records)
    track_counts = Counter(t for r in records for t in r.get("tracks", []))
    company_counts = Counter(r["company"] for r in records)
    tier1_companies = Counter(
        r["company"] for r in records if r["tier"] == "tier1_staff_senior_ai"
    )

    frontier_targets = [
        "anthropic",
        "openai",
        "deepmind",
        "xai",
        "cursor",
        "perplexity",
        "scale",
        "databricks",
        "snowflake",
        "meta",
        "google",
        "microsoft",
        "amazon",
        "nvidia",
        "cohere",
    ]
    frontier_counts = {}
    for target in frontier_targets:
        cnt = sum(1 for r in records if target in r["company"].lower())
        if cnt:
            frontier_counts[target] = cnt

    manifest = {
        "extracted_at_utc": datetime.now(timezone.utc).isoformat(),
        "source": f"{args.ssh_host}:/home/ubuntu/CareerOS/apps/api/data/career_os.db (mode=ro)",
        "raw_discovered_jobs": payload["raw_total"],
        "with_description_ge_200_chars": payload["with_desc"],
        "duplicates_collapsed": payload["duplicates_collapsed"],
        "unique_ai_engineer_jds": len(records),
        "counts_by_tier": dict(tier_counts),
        "counts_by_track": dict(track_counts.most_common()),
        "top_30_companies_all_tiers": dict(company_counts.most_common(30)),
        "top_25_companies_tier1_staff_senior": dict(tier1_companies.most_common(25)),
        "frontier_and_bigtech_counts": frontier_counts,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"Extracted {len(records)} unique AI Engineer JDs -> {jsonl_path}")
    print(f"  Tier 1 (Staff/Senior/Principal/Lead AI): {tier_counts['tier1_staff_senior_ai']}")
    print(f"  Tier 2 (Unleveled AI / MTS): {tier_counts['tier2_unleveled_ai_mts']}")
    print(f"  Tier 3 (Staff/Senior SWE w/ >=3 GenAI terms): {tier_counts['tier3_senior_swe_genai']}")
    print(f"  Duplicates collapsed: {payload['duplicates_collapsed']}")
    print(f"  Manifest written -> {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
