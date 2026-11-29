"""Structured Japan Top-1% SWE research playbook & live CareerOS pipeline bridge."""

from __future__ import annotations

import re
from collections import Counter
from typing import Any

from sqlalchemy.orm import Session

from app.db.store import get_kv
from app.services.application_assistant.autopilot_runner import (
    _is_submittable_board,
    default_min_match_score,
)
from app.services.application_assistant.job_filter_ranker import job_matches_japan
from app.services.application_assistant.persistence import list_autopilot_jobs


JAPAN_PLAYBOOK_DATA: dict[str, Any] = {
    "marketBenchmarks": {
        "currencyNote": "JPY figures reflect Japan National Tax Agency (NTA), Levels.fyi Tokyo, and TokyoDev/Japan Dev survey benchmarks; USD equivalents are approximate (~¥150 = $1 USD).",
        "ntaNationalAverageJpy": "¥4.8M – ¥4.9M",
        "ntaNationalMedianJpy": "¥4.2M",
        "ntaTop10PercentJpy": "¥8.5M – ¥9.0M+",
        "ntaTop1PercentJpy": "¥18.0M – ¥18.5M+",
        "tokyoDevOverallMedianJpy": "¥9.5M",
        "tokyoDevForeignSubsidiaryMedianJpy": "¥11.5M",
        "tokyoDevGlobalRemoteEorMedianJpy": "¥13.5M",
        "tier1SeniorStaffRangeJpy": "¥20.0M – ¥55.0M+",
        "englishFirstVisaSponsorshipRate": "~77% on curated English-only Japan boards (Japan Dev / TokyoDev)",
        "incomeLadder": [
            {
                "label": "Japan National Median (All Workers)",
                "jpy": "¥4.2M",
                "numericMillion": 4.2,
                "percentile": "50th pct",
                "tone": "muted",
            },
            {
                "label": "Domestic SWE Average",
                "jpy": "¥5.5M",
                "numericMillion": 5.5,
                "percentile": "Tech baseline",
                "tone": "muted",
            },
            {
                "label": "Japan NTA Top 10% Wage Earner",
                "jpy": "¥8.8M",
                "numericMillion": 8.8,
                "percentile": "Top 10%",
                "tone": "accent",
            },
            {
                "label": "TokyoDev Int'l SWE Median",
                "jpy": "¥9.5M",
                "numericMillion": 9.5,
                "percentile": "Top ~7%",
                "tone": "accent",
            },
            {
                "label": "Foreign Subsidiary SWE Median",
                "jpy": "¥11.5M",
                "numericMillion": 11.5,
                "percentile": "Top ~4%",
                "tone": "accent",
            },
            {
                "label": "Japan NTA Top 1% Wage Earner",
                "jpy": "¥18.5M+",
                "numericMillion": 18.5,
                "percentile": "Top 1%",
                "tone": "success",
            },
            {
                "label": "J-Skip 1-Year PR Fast-Track",
                "jpy": "¥20.0M+",
                "numericMillion": 20.0,
                "percentile": "Super-HSP",
                "tone": "success",
            },
            {
                "label": "Tier-1 US/AI Lab Senior–Staff Tokyo",
                "jpy": "¥25M – ¥55M",
                "numericMillion": 35.0,
                "percentile": "Top 0.3%",
                "tone": "success",
            },
        ],
    },
    "companyTiers": [
        {
            "id": "indeed-jp",
            "name": "Indeed (Tokyo R&D Hub)",
            "tier": 1,
            "tierLabel": "Tier 1 · Global / AI Labs (Top 1% Guarantee)",
            "tcRangeJpy": "¥14.4M – ¥41.5M+ (Median ~¥24.1M)",
            "tcRangeUsdApprox": "$96K – $277K+",
            "compDrivers": "High base + cash bonus + RSUs",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "Consistently ranks among Tokyo's highest-paying tech hubs on Levels.fyi; strong overseas relocation pipeline.",
            "matchAliases": ["indeed"],
        },
        {
            "id": "google-jp",
            "name": "Google (Tokyo)",
            "tier": 1,
            "tierLabel": "Tier 1 · Global / AI Labs (Top 1% Guarantee)",
            "tcRangeJpy": "¥16.3M – ¥51.5M+",
            "tcRangeUsdApprox": "$109K – $343K+",
            "compDrivers": "Strong base + GSUs (Alphabet RSUs) + bonus",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "L5 Senior and L6 Staff bands comfortably exceed J-Skip ¥20M threshold and Japan Top 1% income.",
            "matchAliases": ["google"],
        },
        {
            "id": "openai-jp",
            "name": "OpenAI / Anthropic / xAI / Cursor (Tokyo)",
            "tier": 1,
            "tierLabel": "Tier 1 · Global / AI Labs (Top 1% Guarantee)",
            "tcRangeJpy": "¥22.0M – ¥55.0M+",
            "tcRangeUsdApprox": "$147K – $367K+",
            "compDrivers": "Frontier AI base + high-upside equity / PPUs",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "Applied AI / Forward Deployed / Enterprise Backend hubs in Tokyo hiring English-first engineers.",
            "matchAliases": ["openai", "anthropic", "xai", "cursor"],
        },
        {
            "id": "amazon-jp",
            "name": "Amazon / AWS (Tokyo)",
            "tier": 1,
            "tierLabel": "Tier 1 · Global / AI Labs (Top 1% Guarantee)",
            "tcRangeJpy": "¥15.0M – ¥28.0M+ (Median ~¥18.3M)",
            "tcRangeUsdApprox": "$100K – $187K+",
            "compDrivers": "Base + Year 1-2 sign-on + backloaded AMZN RSUs",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "SDE II / SDE III teams operate in English; prior Amazon experience strongly accelerates recruiter callbacks.",
            "matchAliases": ["amazon", "aws"],
        },
        {
            "id": "us-cloud-ai",
            "name": "Databricks / Stripe / Snowflake / Cloudflare / Datadog / Notion / Wayve",
            "tier": 1,
            "tierLabel": "Tier 1 · Global / AI Labs (Top 1% Guarantee)",
            "tcRangeJpy": "¥18.0M – ¥40.0M+",
            "tcRangeUsdApprox": "$120K – $267K+",
            "compDrivers": "US-calibrated base + equity + global bonus",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "Publicly submittable Greenhouse/Ashby boards; high demand for FDE, Distributed Systems, Cloud, and ML Infra.",
            "matchAliases": [
                "databricks",
                "stripe",
                "snowflake",
                "cloudflare",
                "datadog",
                "notion",
                "wayve",
                "clickhouse",
            ],
        },
        {
            "id": "quant-tokyo",
            "name": "Tokyo Quant & HFT (Jane Street, Citadel, Optiver, IMC, Jump, HRT, Tower, Millennium)",
            "tier": 1,
            "tierLabel": "Tier 1 · Global / AI Labs (Top 1% Guarantee)",
            "tcRangeJpy": "¥25.0M – ¥65.0M+",
            "tcRangeUsdApprox": "$167K – $433K+",
            "compDrivers": "High base + performance cash bonus",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "Top end of Tokyo cash compensation; prioritizes low-latency C++/Rust, distributed systems, and infra reliability.",
            "matchAliases": ["jane street", "citadel", "optiver", "imc", "jump", "hudson", "tower", "millennium"],
        },
        {
            "id": "woven-toyota",
            "name": "Woven by Toyota",
            "tier": 2,
            "tierLabel": "Tier 2 · English-First Tokyo Scaleups (Top 1% – Top 5%)",
            "tcRangeJpy": "¥12.0M – ¥22.0M+ (Median ~¥17.1M)",
            "tcRangeUsdApprox": "$80K – $147K+",
            "compDrivers": "Strong local base + RSU/bonus equivalent",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "Primary Tokyo anchor for autonomous driving, AI platforms, MLOps, and safety-critical backend/cloud.",
            "matchAliases": ["woven by toyota", "woven"],
        },
        {
            "id": "paypay-group",
            "name": "PayPay / PayPay Card / PayPay Securities",
            "tier": 2,
            "tierLabel": "Tier 2 · English-First Tokyo Scaleups (Top 1% – Top 5%)",
            "tcRangeJpy": "¥9.1M – ¥18.0M+ (Senior / Lead bands higher)",
            "tcRangeUsdApprox": "$61K – $120K+",
            "compDrivers": "Base + performance bonus + stock options",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "Majority international engineering org in Tokyo; fast Greenhouse hiring for Backend (Java/Go), Cloud, Security, Data.",
            "matchAliases": ["paypay", "paypay card", "paypay securities"],
        },
        {
            "id": "mercari-global",
            "name": "Mercari / SmartNews / Rakuten / Money Forward",
            "tier": 2,
            "tierLabel": "Tier 2 · English-First Tokyo Scaleups (Top 1% – Top 5%)",
            "tcRangeJpy": "¥8.0M – ¥20.0M (Principal / EM reaches Top 1%)",
            "tcRangeUsdApprox": "$53K – $133K",
            "compDrivers": "Base + semi-annual bonus + Japanese RSUs",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "Proven visa-sponsoring English hubs; excellent entry bridge into Tokyo if foreign-hub hiring cycles tighten.",
            "matchAliases": ["mercari", "smartnews", "rakuten", "money forward"],
        },
        {
            "id": "tokyo-ai-scaleups",
            "name": "Mujin / Tailor / Alpaca / Appier / Airwallex / Tenstorrent / Kraken Tech",
            "tier": 2,
            "tierLabel": "Tier 2 · English-First Tokyo Scaleups (Top 1% – Top 5%)",
            "tcRangeJpy": "¥10.0M – ¥24.0M+",
            "tcRangeUsdApprox": "$67K – $160K+",
            "compDrivers": "Competitive Tokyo base + equity upside",
            "englishOnly": True,
            "visaSponsorship": True,
            "notes": "High concentration of active open Greenhouse/Ashby/Lever SWE roles in robotics, AI, fintech, and dev infra.",
            "matchAliases": ["mujin", "tailor", "alpaca", "appier", "airwallex", "tenstorrent", "kraken"],
        },
        {
            "id": "legacy-siers",
            "name": "Traditional Domestic SIers & Legacy Enterprises (e.g., traditional NTT Data / Fujitsu tracks)",
            "tier": 3,
            "tierLabel": "Tier 3 · Avoid for Top-1% US-Parity Goal",
            "tcRangeJpy": "¥5.0M – ¥11.0M",
            "tcRangeUsdApprox": "$33K – $73K",
            "compDrivers": "Seniority-based base + biannual bonus",
            "englishOnly": False,
            "visaSponsorship": False,
            "notes": "Strict seniority pay curves, JLPT N1/N2 requirements, and Rirekisho expectations keep packages far below Top 1%.",
            "matchAliases": [],
        },
    ],
    "visaPathways": [
        {
            "id": "j-skip",
            "name": "J-Skip (Special Highly Skilled Professional)",
            "badge": "Best Track · 1-Year PR",
            "prTimeline": "1 year to Permanent Residency (PR)",
            "requirements": [
                "Employer sponsorship in Japan",
                "Annual guaranteed contractual salary >= ¥20,000,000 (~$133K+ USD)",
                "AND Master's degree (or higher) OR 10+ years of relevant software engineering experience",
            ],
            "perks": [
                "Completely bypasses the HSP points calculation table",
                "Eligible for Permanent Residency after just 1 year in Japan",
                "Spouse receives broad full-time work authorization across general fields",
                "Priority ISA processing and airport fast-track immigration lanes",
            ],
            "caveat": "Discretionary bonuses and volatile unvested stock may be scrutinized; verify guaranteed contractual annual comp >= ¥20M.",
        },
        {
            "id": "hsp",
            "name": "HSP (Highly Skilled Professional — Points Visa)",
            "badge": "70+ pts -> 3-Yr PR · 80+ pts -> 1-Yr PR",
            "prTimeline": "1 year PR at 80+ points · 3 years PR at 70–79 points",
            "requirements": [
                "Accumulate 70+ (or 80+) points on Japan ISA's official table",
                "Minimum ¥3M annual income floor + sponsoring employer in Japan",
            ],
            "perks": [
                "Uniform 5-year visa period granted immediately",
                "80+ points also unlocks 1-year PR even if base salary is ¥12M–¥19M (below J-Skip)",
                "Full-time spouse work permission and multiple related activities allowed",
            ],
            "caveat": "Age points drop at 30, 35, and 40 (0 pts at 40+), so apply early or use Master's + JLPT N2/N1 + Top Global Uni bonuses.",
        },
        {
            "id": "engineering-humanities",
            "name": "Engineer / Specialist in Humanities / Int'l Services",
            "badge": "Standard Work Visa",
            "prTimeline": "5–10 years to PR (unless upgraded later via HSP points)",
            "requirements": [
                "Bachelor's degree in CS/related field OR 10+ years documented industry experience",
                "Japanese employer sponsor issuing Certificate of Eligibility (COE, ~1–3 months)",
            ],
            "perks": [
                "No minimum salary threshold above standard domestic market parity",
                "Zero Japanese language requirement for immigration itself",
            ],
            "caveat": "Later transition to HSP or direct 80-pt PR calculation is straightforward once employed in Japan.",
        },
    ],
    "hspPointsTable": {
        "education": [
            {"id": "phd", "label": "Doctorate (PhD)", "points": 30},
            {"id": "masters", "label": "Master's / Professional Degree", "points": 20},
            {"id": "bachelors", "label": "Bachelor's Degree", "points": 10},
            {"id": "none", "label": "No University Degree", "points": 0},
        ],
        "experience": [
            {"id": "10plus", "label": "10+ years", "points": 20},
            {"id": "7to9", "label": "7 – 9 years", "points": 15},
            {"id": "5to6", "label": "5 – 6 years", "points": 10},
            {"id": "3to4", "label": "3 – 4 years", "points": 5},
            {"id": "under3", "label": "Under 3 years", "points": 0},
        ],
        "age": [
            {"id": "under30", "label": "Under 30", "points": 15},
            {"id": "30to34", "label": "30 – 34", "points": 10},
            {"id": "35to39", "label": "35 – 39", "points": 5},
            {"id": "40plus", "label": "40 or older", "points": 0},
        ],
        "bonuses": [
            {"id": "jlpt_n1", "label": "JLPT N1 (or BJT 480+)", "points": 15},
            {"id": "jlpt_n2", "label": "JLPT N2 (or BJT 400+)", "points": 10},
            {"id": "top_uni", "label": "Top Global / Japanese University Bonus", "points": 10},
            {"id": "rd_company", "label": "Employer R&D Ratio > 3% of Revenue", "points": 5},
            {"id": "sme_bonus", "label": "Certified Innovative SME Employer", "points": 10},
        ],
    },
    "callbackPlaybook": {
        "resumeRules": [
            {
                "title": "Use a Western 1–2 Page Resume (Never Rirekisho for Tier 1/2)",
                "detail": "English-first tech hubs and US subsidiaries in Tokyo reject traditional handwritten/photo Rirekisho formats in favor of crisp ATS-friendly 1–2 page impact resumes.",
            },
            {
                "title": "State Visa & HSP/J-Skip Eligibility on Line 2",
                "detail": "Overseas applicants get filtered when recruiters assume they lack work eligibility. Put degree + years + visa sponsorship clarity right under your name so HR knows COE is routine.",
            },
            {
                "title": "Lead with High-Demand Tokyo Overseas Stacks & Scale",
                "detail": "Highest callback velocity in Tokyo for non-Japanese speakers: Backend (Python, Go, Java, C++, Rust), AI/ML Infrastructure, Distributed Systems, Kubernetes/Cloud, and Forward Deployed Engineering.",
            },
            {
                "title": "Signal Global Enterprise Pedigree & Ownership Metrics",
                "detail": "Quantify latency reductions, throughput, reliability SLAs, and cross-region delivery — foreign labs and scaleups index heavily on US-scale production ownership.",
            },
        ],
        "outreachChannels": [
            {
                "channel": "LinkedIn Recruiter Optimization",
                "action": "Set LinkedIn location or 'Open to Work (Relocate)' to Tokyo, Japan and put core stack + 'Open to Tokyo Relocation' in your headline.",
                "why": "Tokyo headhunters search LinkedIn by city/relocation filters first; appearing in Tokyo searches multiplies inbound InMails.",
            },
            {
                "channel": "Tokyo Specialist Tech Recruiters",
                "action": "Engage bilingual tech recruiters at Wahl+Case, Robert Walters Japan, Michael Page Japan, Specialized Group, and Hays Japan.",
                "why": "Many ¥15M–¥30M confidential senior roles at Tier-1/2 firms are filled via specialist recruiters before hitting public aggregators.",
            },
            {
                "channel": "Direct ATS & Curated English Boards",
                "action": "Apply directly on Greenhouse/Ashby/Lever boards surfaced on Japan Dev, Ranked.jp, and CareerOS Autopilot.",
                "why": "77%+ of curated English-only listings explicitly budget COE visa sponsorship (~1–3 months) and interview in English.",
            },
        ],
        "interviewTips": [
            {
                "title": "Nail the 'Why Japan?' Question (Remove Flight Risk)",
                "detail": "Tokyo recruiters screen heavily for foreign hires who quit within 12 months due to culture shock. Anchor your answer on long-term East Asia career growth, engineering craft in Tokyo's AI/robotics/fintech hub, and concrete relocation readiness — avoid vague anime/travel reasons.",
            },
            {
                "title": "Calm, Structured, Collaborative Signal",
                "detail": "Even at US-owned Tokyo offices, interviews prize clear written communication, humility in trade-offs, and collaborative system design over combative ego.",
            },
            {
                "title": "Clarify COE & Onboarding Timeline Early",
                "detail": "Knowing Certificate of Eligibility (COE) processing takes ~4–10 weeks and HSP/J-Skip moves faster reassures hiring managers planning start dates.",
            },
        ],
        "outreachTemplate": (
            "Hi [Name] — I'm a Senior Software Engineer (9 yrs experience, MS CS, Microsoft & Amazon) "
            "focused on distributed backend systems, cloud infrastructure, and applied AI. I'm actively "
            "relocating to Tokyo and qualify directly for Japan's HSP / J-Skip visa tracks. Saw your team "
            "is scaling [Company] Engineering in Tokyo — would love to connect for a quick chat about "
            "senior backend or AI infra openings."
        ),
    },
    "offerTraps": [
        {
            "id": "minashi-zangyo",
            "title": "Minashi Zangyo (みなし残業 — Deemed Overtime)",
            "severity": "warning",
            "summary": "A fixed block of overtime hours (commonly 20–45 hrs/mo) is pre-baked into your monthly base salary.",
            "whatToCheck": "Count anything >45 hrs/month as a red flag. Divide base salary by (160 + minashi hours) to verify your true hourly rate; confirm hours above the cap are paid legally.",
        },
        {
            "id": "rsu-vest-tax",
            "title": "RSU Vesting Tax Trap (Phantom Income)",
            "severity": "danger",
            "summary": "Japan's NTA taxes RSUs as employment income on the exact vesting date, even if you never sell shares.",
            "whatToCheck": "Confirm employer/broker supports automatic sell-to-cover and properly prorates multi-year grants by physical workdays inside vs. outside Japan.",
        },
        {
            "id": "npr-5yr",
            "title": "5-Year Non-Permanent Resident (NPR) & Remittance Trap",
            "severity": "warning",
            "summary": "Foreign nationals in Japan <=5 years out of 10 avoid Japanese tax on foreign-source income only if NOT remitted into Japan.",
            "whatToCheck": "Avoid transferring foreign investment gains/dividends into Japanese banks in years with overseas income. At Year 5+, worldwide income becomes fully taxable in Japan.",
        },
        {
            "id": "juminzei-lag",
            "title": "Year-2 Resident Tax (Juminzei) Shock",
            "severity": "accent",
            "summary": "Local inhabitant tax (~10% of prior year's taxable income) is not billed in Year 1 — it hits monthly paychecks starting June of Year 2.",
            "whatToCheck": "Budget net take-home cash using Year-2 tax withholding (~30%–45% marginal effective range at ¥18M–¥30M+) rather than Year-1 paychecks.",
        },
        {
            "id": "relocation-clawback",
            "title": "Relocation & Visa Repayment Clawbacks",
            "severity": "warning",
            "summary": "Overseas offers often bundle ¥1M–¥2.5M+ relocation support with 12–24 month repayment clauses.",
            "whatToCheck": "Negotiate prorated/sliding-scale forgiveness (monthly or quarterly amortization) instead of a 100% cliff repayment.",
        },
    ],
    "sources": [
        {"title": "Japan National Tax Agency (NTA) Private-Sector Wage Survey", "scope": "National average ¥4.8–4.9M, Top 10% ~¥8.8M, Top 1% ~¥18.5M+"},
        {"title": "Immigration Services Agency of Japan (ISA / MOJ) — HSP & J-Skip Guidelines", "scope": "J-Skip ¥20M + MS/10yr -> 1-yr PR; Official 70/80-point HSP table"},
        {"title": "Levels.fyi — Software Engineer Compensation in Tokyo, Japan", "scope": "Indeed (~¥24.1M median), Google (¥16.3M–¥51.5M+), Amazon (~¥18.3M), Woven (~¥17.1M), Mercari, PayPay"},
        {"title": "TokyoDev Developer Survey & Japan Dev Hiring Benchmarks", "scope": "¥9.5M–¥13.5M int'l SWE medians, ~77% English-only visa sponsorship, Minashi Zangyo norms"},
    ],
}


def _parse_years_experience(raw: Any) -> int:
    if raw is None:
        return 0
    m = re.search(r"\d+", str(raw))
    return int(m.group(0)) if m else 0


def _salary_points_for_jpy(salary_million: float, age_bracket: str) -> int:
    """Official ISA approximate salary points (300万 floor; max 40 pts at ¥10M+ under age rules)."""
    if salary_million >= 10.0:
        return 40
    if salary_million >= 9.0:
        return 35
    if salary_million >= 8.0:
        return 30
    if salary_million >= 7.0:
        return 25 if age_bracket in ("under30", "30to34", "35to39") else 20
    if salary_million >= 6.0:
        return 20 if age_bracket in ("under30", "30to34") else 15
    if salary_million >= 5.0:
        return 15 if age_bracket == "under30" else 10
    if salary_million >= 4.0 and age_bracket == "under30":
        return 10
    return 0


def _match_company_tier(company: str) -> int | None:
    low = (company or "").strip().lower()
    if not low:
        return None
    for entry in JAPAN_PLAYBOOK_DATA["companyTiers"]:
        for alias in entry.get("matchAliases") or []:
            if alias in low:
                return int(entry["tier"])
    return None


def _extract_profile_fit(profile: dict[str, Any]) -> dict[str, Any]:
    education = profile.get("education") or []
    edu_text = " ".join(
        f"{e.get('degree', '')} {e.get('discipline', '')} {e.get('school', '')}"
        for e in education
        if isinstance(e, dict)
    ).lower()
    has_phd = any(k in edu_text for k in ("phd", "doctor", "doctorate"))
    has_masters = any(k in edu_text for k in ("master", "m.s", "msc", "mba", "graduate"))
    has_bachelors = any(k in edu_text for k in ("bachelor", "b.s", "bsc", "b.tech", "undergraduate"))

    if has_phd:
        degree_id, degree_label, degree_pts = "phd", "Doctorate (PhD)", 30
    elif has_masters:
        degree_id, degree_label, degree_pts = "masters", "Master's Degree", 20
    elif has_bachelors:
        degree_id, degree_label, degree_pts = "bachelors", "Bachelor's Degree", 10
    else:
        degree_id, degree_label, degree_pts = "none", "Not specified", 0

    years_exp = _parse_years_experience(profile.get("yearsExperience"))
    if years_exp >= 10:
        exp_id, exp_pts = "10plus", 20
    elif years_exp >= 7:
        exp_id, exp_pts = "7to9", 15
    elif years_exp >= 5:
        exp_id, exp_pts = "5to6", 10
    elif years_exp >= 3:
        exp_id, exp_pts = "3to4", 5
    else:
        exp_id, exp_pts = "under3", 0

    raw_companies: list[str] = []
    for item in (profile.get("workExperience") or profile.get("experience") or []):
        if isinstance(item, dict):
            comp = str(item.get("company") or "").strip()
            if comp and comp not in raw_companies:
                raw_companies.append(comp)

    title = str(profile.get("currentTitle") or profile.get("headline") or "Software Engineer").strip()
    base_no_age_sal = degree_pts + exp_pts
    # Realistic scenario estimates (assuming age 30-34 = 10 pts)
    est_at_18m = base_no_age_sal + 10 + _salary_points_for_jpy(18.0, "30to34")
    est_at_12m = base_no_age_sal + 10 + _salary_points_for_jpy(12.0, "30to34")
    j_skip_eligible = has_phd or has_masters or years_exp >= 10

    header_parts = [p for p in (title, f"{years_exp}+ yrs exp" if years_exp else "", degree_label if degree_pts else "") if p]
    if raw_companies:
        header_parts.append("ex-" + " / ".join(raw_companies[:2]))
    suggested_header = (
        f"{' · '.join(header_parts)} | "
        f"Requires Japan visa sponsorship — {'J-Skip (1-Yr PR) & ' if j_skip_eligible else ''}HSP points eligible"
    )

    return {
        "currentTitle": title,
        "yearsExperience": years_exp,
        "experienceBracketId": exp_id,
        "experiencePoints": exp_pts,
        "highestDegreeId": degree_id,
        "highestDegreeLabel": degree_label,
        "educationPoints": degree_pts,
        "hasPhd": has_phd,
        "hasMasters": has_masters,
        "hasBachelors": has_bachelors,
        "notableCompanies": raw_companies[:4],
        "baseHspPointsWithoutAgeOrSalary": base_no_age_sal,
        "estimatedHspAt18mAge30to34": est_at_18m,
        "estimatedHspAt12mAge30to34": est_at_12m,
        "jSkipEligibleAt20m": j_skip_eligible,
        "suggestedResumeHeader": suggested_header,
    }


def _build_live_pipeline(db: Session) -> dict[str, Any]:
    all_jobs = list_autopilot_jobs(db)
    jp_jobs = [j for j in all_jobs if job_matches_japan(j)]

    status_counts = Counter(str(j.get("status") or "UNKNOWN") for j in jp_jobs)
    queued_jp = [j for j in jp_jobs if j.get("status") == "QUEUED"]
    submittable_jp = [j for j in queued_jp if _is_submittable_board(j)]

    company_counts = Counter(str(j.get("company") or "Unknown") for j in submittable_jp)
    tier_counts = {1: 0, 2: 0, 3: 0, "other": 0}
    enriched_top: list[dict[str, Any]] = []

    sorted_sub = sorted(
        submittable_jp,
        key=lambda j: (-float(j.get("queuePriority") or 0.0), -float(j.get("matchScore") or 0.0)),
    )
    for j in sorted_sub:
        tier = _match_company_tier(str(j.get("company") or ""))
        if tier in (1, 2, 3):
            tier_counts[tier] += 1
        else:
            tier_counts["other"] += 1
        if len(enriched_top) < 35:
            enriched_top.append({
                "id": str(j.get("id") or ""),
                "company": str(j.get("company") or ""),
                "title": str(j.get("title") or ""),
                "location": str(j.get("location") or ""),
                "applicationUrl": str(j.get("applicationUrl") or ""),
                "matchScore": round(float(j.get("matchScore") or 0.0), 1),
                "tier": tier,
            })

    return {
        "totalJapanJobs": len(jp_jobs),
        "queued": status_counts.get("QUEUED", 0),
        "submittableQueued": len(submittable_jp),
        "needsReview": status_counts.get("NEEDS_REVIEW", 0),
        "submitted": status_counts.get("SUBMITTED", 0),
        "skipped": status_counts.get("SKIPPED", 0),
        "minMatchScore": default_min_match_score(),
        "tier1Queued": tier_counts[1],
        "tier2Queued": tier_counts[2],
        "otherQueued": tier_counts["other"] + tier_counts[3],
        "companyCounts": [
            {"company": comp, "count": cnt, "tier": _match_company_tier(comp)}
            for comp, cnt in company_counts.most_common()
        ],
        "topQueuedJobs": enriched_top,
    }


def build_japan_playbook_response(db: Session) -> dict[str, Any]:
    """Build complete Japan Top-1% research + live profile fit + queued jobs payload."""
    profile = get_kv(db, "profile") or {}
    return {
        "success": True,
        **JAPAN_PLAYBOOK_DATA,
        "profileFit": _extract_profile_fit(profile),
        "livePipeline": _build_live_pipeline(db),
    }
