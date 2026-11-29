"""Persistence layer for Application Assistant entities."""

from __future__ import annotations

import logging
import re
import threading
from typing import Any
from urllib.parse import parse_qs, urlparse

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.db.store import (
    EntityStore,
    delete_entity,
    get_entity,
    get_kv,
    json_field,
    list_entities,
    list_entities_by_json_equals,
    new_id,
    now_iso,
    set_kv,
    upsert_entity,
)

logger = logging.getLogger("career_os.application_assistant.persistence")
from app.services.application_assistant.company_cap import COUNTED_STATUSES
from app.services.application_assistant.demo_data import is_demo_application, is_demo_job
from app.services.application_assistant.domain import (
    ApplicationStatus,
    DiscoveryRunStatus,
)
from app.services.tracking_email import build_tracking_email

ENTITY_DISCOVERY_RUN = "aa_discovery_run"
ENTITY_DISCOVERED_JOB = "aa_discovered_job"
ENTITY_JOB_MATCH = "aa_job_match"
ENTITY_APPLICATION_DRAFT = "aa_application_draft"
ENTITY_ANSWER_LIBRARY = "aa_answer_library"
ENTITY_BROWSER_RUN = "aa_browser_run"
ENTITY_AUTOPILOT_RUN = "aa_autopilot_run"
ENTITY_AUTOPILOT_JOB = "aa_autopilot_job"
KV_SETTINGS = "application_assistant_settings"

# The Off/Honest/Aggressive resume-optimization dial. Each mode resolves to a
# concrete preset for form-answer inference (allowInferredAnswers + the
# auto-accept/review confidence thresholds already used by field mapping).
# Bullet-level resume tailoring (see services/resume_intelligence/tailoring.py)
# reads this same mode — Off skips rewriting entirely, Honest/Aggressive both
# stay evidence-grounded (the generator never fabricates), differing only in
# phrasing latitude.
# How hard to tailor the resume, and how confident an answer must be before it
# is filled into a form, are two unrelated decisions. They used to ride on one
# setting: choosing "aggressive" tailoring also dropped the auto-accept
# threshold from 0.90 to 0.75 and the review threshold from 0.70 to 0.50, so
# asking for stronger resume wording quietly made the system fill in form
# answers it was far less sure about - on exactly the postings the candidate
# matches worst, since that is when aggressive mode is selected.
#
# Form-answering confidence is now fixed across modes. Tailoring mode governs
# the resume only. Override the thresholds explicitly if they ever need to
# change; they must not move as a side effect of a tailoring choice.
_FORM_ANSWER_CONFIDENCE = {"autoAcceptConfidence": 0.90, "reviewConfidence": 0.70}

TAILORING_MODE_PRESETS: dict[str, dict[str, Any]] = {
    "off": {"allowInferredAnswers": False, **_FORM_ANSWER_CONFIDENCE},
    "honest": {"allowInferredAnswers": True, **_FORM_ANSWER_CONFIDENCE},
    "aggressive": {"allowInferredAnswers": True, **_FORM_ANSWER_CONFIDENCE},
}


def default_settings() -> dict[str, Any]:
    from app.config import settings as app_settings

    return {
        "enabled": True,
        "tailoringMode": "off",
        "allowInferredAnswers": False,
        "llm": {
            "enabled": True,
            "baseUrl": "",
            "model": "",
            "apiKey": "",
            "timeout": 60,
            "maxRetries": 2,
            "confidenceThreshold": 0.7,
            "provider": "",
        },
        "browser": {
            "headed": True,
            "timeout": 60000,
            "profileDir": "",
        },
        "domainAllowlist": [],
        "fieldMapping": {
            "enabled": True,
            "mode": "agent_assisted",
            "includePageText": True,
            "pageTextMaxChars": 4000,
            "mappingModel": "",
            "visionEnabled": False,
            "visionModel": "",
            "autoAcceptConfidence": 0.90,
            "reviewConfidence": 0.70,
            "maxScreenshotFields": 10,
            "fallbackToRules": True,
            "maxFieldsPerRequest": 50,
        },
    }


def get_settings(db: Session) -> dict[str, Any]:
    stored = get_kv(db, KV_SETTINGS)
    if not stored:
        return default_settings()
    defaults = default_settings()
    merged = {**defaults, **stored}
    if "llm" in stored:
        merged["llm"] = {**defaults["llm"], **stored["llm"]}
    if "browser" in stored:
        merged["browser"] = {**defaults["browser"], **stored["browser"]}
    if "fieldMapping" in stored:
        merged["fieldMapping"] = {**defaults["fieldMapping"], **stored["fieldMapping"]}
    return merged


def save_settings(db: Session, settings: dict[str, Any]) -> dict[str, Any]:
    current = get_settings(db)
    merged = {**current, **settings}
    mode = settings.get("tailoringMode")
    if mode in TAILORING_MODE_PRESETS:
        preset = TAILORING_MODE_PRESETS[mode]
        merged["allowInferredAnswers"] = preset["allowInferredAnswers"]
        merged["fieldMapping"] = {
            **current.get("fieldMapping", {}),
            **merged.get("fieldMapping", {}),
            "autoAcceptConfidence": preset["autoAcceptConfidence"],
            "reviewConfidence": preset["reviewConfidence"],
        }
    set_kv(db, KV_SETTINGS, merged)
    return merged


# ── Discovery Runs ────────────────────────────────────────────────────────────

def create_discovery_run(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    run = {
        "id": new_id("disc_"),
        "status": DiscoveryRunStatus.PENDING.value,
        "jobsFound": 0,
        "logs": [],
        "createdAt": now_iso(),
        "updatedAt": now_iso(),
        **payload,
    }
    return upsert_entity(db, ENTITY_DISCOVERY_RUN, run)


def get_discovery_run(db: Session, run_id: str) -> dict[str, Any] | None:
    return get_entity(db, ENTITY_DISCOVERY_RUN, run_id)


def update_discovery_run(db: Session, run_id: str, patch: dict[str, Any]) -> dict[str, Any] | None:
    current = get_discovery_run(db, run_id)
    if not current:
        return None
    merged = {**current, **patch, "updatedAt": now_iso()}
    return upsert_entity(db, ENTITY_DISCOVERY_RUN, merged)


def list_discovery_runs(db: Session) -> list[dict[str, Any]]:
    return sorted(
        list_entities(db, ENTITY_DISCOVERY_RUN),
        key=lambda r: r.get("createdAt", ""),
        reverse=True,
    )


def append_discovery_log(db: Session, run_id: str, log_entry: dict[str, Any]) -> None:
    run = get_discovery_run(db, run_id)
    if not run:
        return
    logs = run.get("logs", [])
    logs.append(log_entry)
    update_discovery_run(db, run_id, {"logs": logs})


# ── Discovered Jobs ───────────────────────────────────────────────────────────

def upsert_discovered_job(db: Session, job: dict[str, Any]) -> dict[str, Any]:
    if not job.get("id"):
        job["id"] = new_id("job_")
    if not job.get("dateDiscovered"):
        job["dateDiscovered"] = now_iso()
    return upsert_entity(db, ENTITY_DISCOVERED_JOB, job)


def list_discovered_jobs(
    db: Session,
    *,
    discovery_run_id: str | None = None,
    active_only: bool = True,
    exclude_demo: bool = True,
) -> list[dict[str, Any]]:
    jobs = list_entities(db, ENTITY_DISCOVERED_JOB)
    if discovery_run_id:
        jobs = [j for j in jobs if j.get("discoveryRunId") == discovery_run_id]
    if active_only:
        jobs = [j for j in jobs if j.get("active", True)]
    if exclude_demo:
        jobs = [j for j in jobs if not is_demo_job(j)]
    return sorted(jobs, key=lambda j: j.get("dateDiscovered", ""), reverse=True)


def get_discovered_job(db: Session, job_id: str) -> dict[str, Any] | None:
    return get_entity(db, ENTITY_DISCOVERED_JOB, job_id)


# ── Job Matches ───────────────────────────────────────────────────────────────

def save_job_match(db: Session, match: dict[str, Any]) -> dict[str, Any]:
    job_id = match.get("jobId", "")
    existing = list_entities(db, ENTITY_JOB_MATCH)
    for m in existing:
        if m.get("jobId") == job_id:
            match["id"] = m["id"]
            break
    if not match.get("id"):
        match["id"] = new_id("match_")
    return upsert_entity(db, ENTITY_JOB_MATCH, match)


def get_job_match(db: Session, job_id: str) -> dict[str, Any] | None:
    for m in list_entities(db, ENTITY_JOB_MATCH):
        if m.get("jobId") == job_id:
            return m
    return None


def job_matches_by_job_id(db: Session) -> dict[str, dict[str, Any]]:
    """Every saved match keyed by job id, in one read.

    Same answer as calling get_job_match per job (the first stored match for a
    job wins), without one full scan of the match table per job.
    """
    by_job: dict[str, dict[str, Any]] = {}
    for m in list_entities(db, ENTITY_JOB_MATCH):
        job_id = m.get("jobId")
        if job_id and job_id not in by_job:
            by_job[job_id] = m
    return by_job


# ── Application Drafts ────────────────────────────────────────────────────────

_DRAFT_PRESERVE_ON_RECREATE = frozenset({
    "status",
    "progress",
    "fields",
    "verifiedCount",
    "reviewCount",
    "missingCount",
    "conflictingCount",
    "screenshots",
    "errors",
    "browserRunId",
    "createdAt",
    "resumeId",
})


def application_id_for_job(job_id: str) -> str:
    """Stable application id for a discovered job — one job, one application."""
    safe = re.sub(r"[^a-zA-Z0-9_]+", "_", str(job_id)).strip("_")
    return f"app_{safe}"[:120]


_STATUS_KEEP_RANK = {
    "in_progress": 6,
    "needs_review": 5,
    "ready_to_prepare": 4,
    "blocked": 3,
    "submitted": 2,
    "archived": 1,
}


def normalize_application_url(url: str | None) -> str:
    if not url:
        return ""
    parsed = urlparse(url.strip())
    host = parsed.netloc.lower()
    path = parsed.path.rstrip("/").lower()
    query = parse_qs(parsed.query)
    if "gh_jid" in query and query["gh_jid"]:
        return f"{host}{path}?gh_jid={query['gh_jid'][0]}"
    return f"{host}{path}"


def _application_identity_key(draft: dict[str, Any]) -> str:
    job_id = draft.get("jobId")
    if job_id:
        return f"job:{job_id}"
    url_key = normalize_application_url(draft.get("jobUrl"))
    if url_key:
        return f"url:{url_key}"
    return f"id:{draft.get('id')}"


def _application_keep_score(draft: dict[str, Any]) -> tuple[Any, ...]:
    return (
        _STATUS_KEEP_RANK.get(str(draft.get("status") or ""), 0),
        len(draft.get("fields") or []),
        int(draft.get("verifiedCount") or 0),
        draft.get("updatedAt") or "",
    )


def cleanup_duplicate_application_drafts(db: Session) -> int:
    """Remove duplicate drafts for the same job, keeping the most advanced record."""
    drafts = [
        draft
        for draft in list_entities(db, ENTITY_APPLICATION_DRAFT)
        if not is_demo_application(draft)
    ]
    grouped: dict[str, list[dict[str, Any]]] = {}
    for draft in drafts:
        grouped.setdefault(_application_identity_key(draft), []).append(draft)

    removed = 0
    for group in grouped.values():
        if len(group) <= 1:
            continue
        group.sort(key=_application_keep_score, reverse=True)
        keeper_id = str(group[0].get("id") or "")
        for duplicate in group[1:]:
            duplicate_id = str(duplicate.get("id") or "")
            if duplicate_id and duplicate_id != keeper_id:
                if delete_application_draft(db, duplicate_id):
                    removed += 1
    if removed:
        db.flush()
    return removed


def get_application_draft_by_job_id(
    db: Session,
    job_id: str,
    *,
    exclude_demo: bool = True,
) -> dict[str, Any] | None:
    if not job_id:
        return None

    canonical_id = application_id_for_job(job_id)
    direct = get_application_draft(db, canonical_id)
    if direct and (not exclude_demo or not is_demo_application(direct)):
        return direct

    matches: list[dict[str, Any]] = []
    for draft in list_entities(db, ENTITY_APPLICATION_DRAFT):
        if draft.get("jobId") != job_id:
            continue
        if exclude_demo and is_demo_application(draft):
            continue
        matches.append(draft)

    if not matches:
        return None
    return max(matches, key=lambda d: d.get("updatedAt", ""))


def create_application_draft(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    job_id = payload.get("jobId")
    existing = get_application_draft_by_job_id(db, job_id, exclude_demo=False) if job_id else None
    if existing:
        metadata_patch = {
            k: v
            for k, v in payload.items()
            if k not in _DRAFT_PRESERVE_ON_RECREATE and k != "id"
        }
        if metadata_patch:
            return update_application_draft(db, existing["id"], metadata_patch) or existing
        return existing

    draft_id = application_id_for_job(job_id) if job_id else new_id("app_")
    try:
        tracking_email = build_tracking_email(payload.get("companyName"), draft_id)
    except Exception:
        tracking_email = None
    draft = {
        "id": draft_id,
        "status": ApplicationStatus.READY_TO_PREPARE.value,
        "progress": 0.0,
        "fields": [],
        "verifiedCount": 0,
        "reviewCount": 0,
        "missingCount": 0,
        "conflictingCount": 0,
        "screenshots": [],
        "errors": [],
        "trackingEmail": tracking_email,
        "createdAt": now_iso(),
        "updatedAt": now_iso(),
        **payload,
    }
    draft["id"] = draft_id
    return upsert_entity(db, ENTITY_APPLICATION_DRAFT, draft)


def get_application_draft(db: Session, app_id: str) -> dict[str, Any] | None:
    return get_entity(db, ENTITY_APPLICATION_DRAFT, app_id)


def update_application_draft(db: Session, app_id: str, patch: dict[str, Any]) -> dict[str, Any] | None:
    current = get_application_draft(db, app_id)
    if not current:
        return None
    merged = {**current, **patch, "updatedAt": now_iso()}
    return upsert_entity(db, ENTITY_APPLICATION_DRAFT, merged)


def list_application_drafts(
    db: Session,
    *,
    status: str | None = None,
    exclude_demo: bool = True,
    cleanup_duplicates: bool = False,
) -> list[dict[str, Any]]:
    if cleanup_duplicates:
        cleanup_duplicate_application_drafts(db)
    drafts = list_entities(db, ENTITY_APPLICATION_DRAFT)
    if exclude_demo:
        drafts = [d for d in drafts if not is_demo_application(d)]
    if status:
        drafts = [d for d in drafts if d.get("status") == status]

    by_job_id: dict[str, dict[str, Any]] = {}
    without_job: list[dict[str, Any]] = []
    for draft in drafts:
        job_id = draft.get("jobId")
        if not job_id:
            without_job.append(draft)
            continue
        previous = by_job_id.get(job_id)
        if not previous or draft.get("updatedAt", "") > previous.get("updatedAt", ""):
            by_job_id[job_id] = draft

    drafts = list(by_job_id.values()) + without_job
    return sorted(drafts, key=lambda d: d.get("updatedAt", ""), reverse=True)


def delete_application_draft(db: Session, app_id: str) -> bool:
    """Remove an application draft and its browser runs."""
    if not get_application_draft(db, app_id):
        return False
    for run in list_entities(db, ENTITY_BROWSER_RUN):
        if run.get("applicationId") == app_id and run.get("id"):
            delete_entity(db, ENTITY_BROWSER_RUN, str(run["id"]))
    delete_entity(db, ENTITY_APPLICATION_DRAFT, app_id)
    return True


def purge_demo_applications(db: Session) -> int:
    """Delete test/demo application drafts left over from dev or integration tests."""
    removed = 0
    for draft in list_entities(db, ENTITY_APPLICATION_DRAFT):
        if not is_demo_application(draft):
            continue
        app_id = str(draft.get("id") or "")
        if app_id and delete_application_draft(db, app_id):
            removed += 1
    return removed


def save_application_fields(db: Session, app_id: str, fields: list[dict[str, Any]]) -> dict[str, Any] | None:
    from app.services.application_assistant.answer_classification import count_classifications

    counts = count_classifications(fields)
    total = len(fields) if fields else 1
    progress = (counts["verified"] + counts.get("manual_only", 0)) / total * 100

    return update_application_draft(db, app_id, {
        "fields": fields,
        "verifiedCount": counts["verified"],
        "reviewCount": counts["inferred"],
        "missingCount": counts["unknown"],
        "conflictingCount": counts["conflict"],
        "progress": round(progress, 1),
    })


# ── Answer Library ────────────────────────────────────────────────────────────

def list_answer_library(db: Session) -> list[dict[str, Any]]:
    return list_entities(db, ENTITY_ANSWER_LIBRARY)


def upsert_answer(db: Session, answer: dict[str, Any]) -> dict[str, Any]:
    if not answer.get("id"):
        answer["id"] = new_id("ans_")
        answer["createdAt"] = now_iso()
    answer["updatedAt"] = now_iso()
    return upsert_entity(db, ENTITY_ANSWER_LIBRARY, answer)


def get_answer(db: Session, answer_id: str) -> dict[str, Any] | None:
    return get_entity(db, ENTITY_ANSWER_LIBRARY, answer_id)


def delete_answer(db: Session, answer_id: str) -> bool:
    return delete_entity(db, ENTITY_ANSWER_LIBRARY, answer_id)


# ── Browser Runs ──────────────────────────────────────────────────────────────

def create_browser_run(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    run = {
        "id": new_id("brun_"),
        "status": "pending",
        "headed": True,
        "startedAt": now_iso(),
        **payload,
    }
    return upsert_entity(db, ENTITY_BROWSER_RUN, run)


def get_browser_run(db: Session, run_id: str) -> dict[str, Any] | None:
    return get_entity(db, ENTITY_BROWSER_RUN, run_id)


def update_browser_run(db: Session, run_id: str, patch: dict[str, Any]) -> dict[str, Any] | None:
    current = get_browser_run(db, run_id)
    if not current:
        return None
    merged = {**current, **patch}
    return upsert_entity(db, ENTITY_BROWSER_RUN, merged)


def index_active_browser_runs(db: Session) -> dict[str, dict[str, Any]]:
    """Map applicationId -> newest active browser run (single query)."""
    by_app: dict[str, dict[str, Any]] = {}
    for run in list_entities(db, ENTITY_BROWSER_RUN):
        if run.get("status") not in ("pending", "running"):
            continue
        app_id = str(run.get("applicationId") or "")
        if not app_id:
            continue
        previous = by_app.get(app_id)
        if not previous or str(run.get("startedAt") or "") >= str(previous.get("startedAt") or ""):
            by_app[app_id] = run
    return by_app


def get_active_browser_run_for_app(db: Session, app_id: str) -> dict[str, Any] | None:
    for run in list_entities(db, ENTITY_BROWSER_RUN):
        if run.get("applicationId") == app_id and run.get("status") in ("pending", "running"):
            return run
    return None


# ── Autopilot Runs & Job Applications ─────────────────────────────────────────

def save_autopilot_run(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    if "id" not in payload:
        payload["id"] = new_id("aprun_")
    if "startedAt" not in payload:
        payload["startedAt"] = now_iso()
    payload["lastHeartbeatAt"] = now_iso()
    return upsert_entity(db, ENTITY_AUTOPILOT_RUN, payload)


def get_autopilot_run(db: Session, run_id: str) -> dict[str, Any] | None:
    return get_entity(db, ENTITY_AUTOPILOT_RUN, run_id)


def get_active_autopilot_run(db: Session) -> dict[str, Any] | None:
    runs = list_entities(db, ENTITY_AUTOPILOT_RUN)
    active = [r for r in runs if r.get("status") in ("RUNNING", "PAUSED")]
    if not active:
        return None
    active.sort(key=lambda r: str(r.get("startedAt") or ""), reverse=True)
    return active[0]


AUTOPILOT_JOBS_CACHE_KEY = "autopilot_jobs_all"
AUTOPILOT_STATS_CACHE_KEY = "autopilot_status_company_stats"

# The job list is invalidated on every write, so this TTL only governs how
# quickly a change made by the background runner (not by the user) appears.
AUTOPILOT_JOBS_TTL_SECONDS = 5.0


def cached_autopilot_jobs() -> list[dict[str, Any]]:
    """Every autopilot job, newest first, from the shared read cache.

    The rows are shared with every other reader, so callers must not mutate them.
    """
    from app.db.store import session_scope
    from app.services.read_cache import read_cache

    def _load() -> list[dict[str, Any]]:
        with session_scope() as db:
            return list_autopilot_jobs(db)

    return read_cache.get(AUTOPILOT_JOBS_CACHE_KEY, AUTOPILOT_JOBS_TTL_SECONDS, _load)


# Bumped on every autopilot-job write, and again once that write commits.
# Caches built from job rows (see /autopilot/readiness) are valid only for
# the generation they were built under. The second bump matters: the first
# fires before the commit, so a read in between still sees the old rows.
_jobs_generation = 0
_jobs_generation_lock = threading.Lock()


def autopilot_jobs_generation() -> int:
    return _jobs_generation


def _bump_autopilot_jobs_generation() -> None:
    global _jobs_generation
    with _jobs_generation_lock:
        _jobs_generation += 1


@event.listens_for(Session, "after_commit")
def _bump_after_job_commit(session: Session) -> None:
    if session.info.pop("autopilot_jobs_written", False):
        _bump_autopilot_jobs_generation()


def _invalidate_autopilot_jobs_cache(db: Session | None = None) -> None:
    """Mark the cached job list and precomputed stats stale so the next read
    picks up this write, without forcing every other concurrent viewer to pay
    a synchronous full rebuild (~5,000+ rows deserialized and sorted).

    This runs on every save/delete below — including every status change the
    batch loop makes while a run is active, which is every few seconds. A
    hard ``invalidate()`` here used to evict the entry outright, so the very
    next dashboard request (from *anyone*, not just the user who triggered
    the write) landed on a cold cache and paid the full rebuild inline. Live
    during a batch run, that made "click Submitted / Manual Review" feel slow
    on nearly every click, not just the first one. ``touch`` keeps serving the
    last-known value immediately while kicking off a background refresh, so a
    write is reflected within one refresh cycle (milliseconds locally)
    without ever blocking a request.
    """
    # No loader is passed here (unlike a typical `touch`): this runs while the
    # caller's own write may still be inside an open session_scope, so firing
    # a background reload immediately risks reading pre-commit state on
    # SQLite. Marking the entries stale without a loader defers the refresh
    # to the next `get()` — by which point the write's session has always
    # already closed — while still avoiding the eviction that forced a
    # synchronous rebuild on that next call.
    from app.services.read_cache import read_cache

    read_cache.touch(AUTOPILOT_JOBS_CACHE_KEY)
    read_cache.touch(AUTOPILOT_STATS_CACHE_KEY)
    _bump_autopilot_jobs_generation()
    if db is not None:
        db.info["autopilot_jobs_written"] = True


# Statuses a job can sit in where there is still something to do. A duplicate
# record in any of these keeps a posting on a list the user works through, even
# after the application has actually been sent.
#
# SUBMISSION_UNKNOWN belongs here: once a sibling record has definitively
# submitted, a maybe-submitted record for the same posting is simply a
# duplicate, and leaving it open would ask the user to check a posting that is
# already settled.
_OPEN_AUTOPILOT_STATUSES = (
    "DISCOVERED", "SCORED", "QUEUED", "APPLYING", "STAGED", "NEEDS_REVIEW",
    "MANUAL_REVIEW", "FAILED", "SUBMISSION_UNKNOWN",
)


#: Query parameters that *are* the posting on boards that keep its id in the
#: query (Indeed ``viewjob?jk=``, HN ``item?id=``, Greenhouse embeds and
#: ``gh_jid`` mirrors, Taleo/JFrog ``job=``). Dropping them made every Indeed
#: job one "posting", and one Indeed submission retired 663 others (#77).
_POSTING_ID_PARAMS = ("jk", "id", "for", "token", "gh_jid", "job", "jobid", "currentjobid")


def canonical_application_url(url: str | None) -> str:
    """Comparable form of an application URL, ignoring tracking query strings."""
    if not url:
        return ""
    raw = str(url).strip()
    base = raw.split("?")[0].split("#")[0].rstrip("/").strip().lower()
    query = {k.lower(): v for k, v in parse_qs(urlparse(raw).query).items()}
    kept = [f"{k}={query[k][0]}" for k in _POSTING_ID_PARAMS if query.get(k)]
    return f"{base}?{'&'.join(kept)}".lower() if kept else base


#: One in-flight attempt per posting, enforced in the database.
ENTITY_APPLICATION_CLAIM = "aa_application_claim"


def application_identity(job: dict[str, Any]) -> str:
    """The stable key identifying the posting this job record applies to.

    The ATS's own posting id is preferred, because the same posting is served
    under several host shapes (``boards.greenhouse.io/<co>/jobs/123``, the
    regional board, the employer's branded mirror carrying ``?gh_jid=123``) and
    a URL-derived key treats each of those as a different job. Falls back to the
    canonical URL when the URL carries no recognisable id.
    """
    from app.services.application_assistant.job_filter_ranker import (
        canonical_ats_posting_id,
    )

    url = str(job.get("applicationUrl") or job.get("url") or "")
    posting_id = canonical_ats_posting_id(url)
    if posting_id:
        return posting_id
    canonical = canonical_application_url(url)
    return f"url:{canonical}" if canonical else ""


def ats_posting_identity(job: dict[str, Any]) -> str:
    """`application_identity`, but only when it is the ATS's own posting id.

    The `url:` fallback drops the query string, so on a board that keeps the
    posting id only in the query two different postings share it. Fine for a
    short in-flight claim; not for permanently refusing or retiring a record,
    which must only ever happen for genuinely the same posting (#37).
    """
    identity = application_identity(job)
    return "" if identity.startswith("url:") else identity


def _identity_claim_id(identity: str) -> str:
    """Row id for an identity's claim. Hashed to fit the 64-char primary key."""
    import hashlib

    return "apclaim_" + hashlib.sha256(identity.encode("utf-8")).hexdigest()[:40]


def claim_application_identity(
    db: Session, identity: str, job_app_id: str, lease_seconds: int = 900
) -> bool:
    """Take the in-flight claim on a posting, or return False if one is held.

    ``claim_job_lock`` admits one worker per *job record*. That is not the same
    guarantee: the same posting routinely has more than one record (re-scraped,
    re-imported, re-queued), and two of those could hold their own record locks
    and submit to the same employer concurrently. This claim is keyed on the
    posting instead, so only one attempt at a posting can be in flight at a time
    no matter how many records point at it.

    Enforced by the database, not by an in-memory set, so it survives a restart
    and holds across processes. Written as a single ``INSERT ... ON CONFLICT DO
    UPDATE ... WHERE``, which SQLite applies atomically: either this caller's
    row lands and rowcount is 1, or the existing claim is still live and the
    guarded update matches nothing and rowcount is 0. There is no window between
    the check and the write for a second caller to slip through.

    The lease expires so a crashed attempt cannot hold a posting forever — the
    same recovery model as the per-record job lock.
    """
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import func, or_
    from sqlalchemy.dialects.sqlite import insert as sqlite_insert

    if not identity:
        # Nothing to key on. Refusing here would block every job whose URL
        # carries no id, so fall through to the per-record lock instead.
        return True

    now = now_iso()
    payload = {
        "identity": identity,
        "jobId": job_app_id,
        "claimedAt": now,
        "expiresAt": (datetime.now(UTC) + timedelta(seconds=lease_seconds)).isoformat(),
    }

    holder = json_field("$.jobId")
    expires_at = json_field("$.expiresAt")

    if "sqlite" in str(db.bind.url):
        from sqlalchemy.dialects.sqlite import insert as dialect_insert
    else:
        from sqlalchemy.dialects.postgresql import insert as dialect_insert

    statement = (
        dialect_insert(EntityStore)
        .values(
            id=_identity_claim_id(identity),
            user_id="default",
            entity_type=ENTITY_APPLICATION_CLAIM,
            payload=payload,
        )
        .on_conflict_do_update(
            index_elements=[EntityStore.id],
            set_={"payload": payload},
            where=or_(
                holder == job_app_id,        # our own claim, being extended
                expires_at.is_(None),        # claimed without an expiry - stale
                expires_at <= now,           # lease ran out (ISO-8601 sorts)
            ),
        )
        .execution_options(synchronize_session=False)
    )

    result = db.execute(statement)
    if not result.rowcount:
        return False
    db.flush()
    return True


def release_application_identity(db: Session, identity: str, job_app_id: str) -> bool:
    """Give up the claim on a posting, if this job is the one holding it."""
    if not identity:
        return False

    from sqlalchemy import delete, func

    statement = (
        delete(EntityStore)
        .where(EntityStore.id == _identity_claim_id(identity))
        .where(EntityStore.entity_type == ENTITY_APPLICATION_CLAIM)
        .where(json_field("$.jobId") == job_app_id)
        .execution_options(synchronize_session=False)
    )
    result = db.execute(statement)
    db.flush()
    return bool(result.rowcount)


def application_identity_holder(db: Session, identity: str) -> str | None:
    """The job id currently holding a posting's claim, if any."""
    if not identity:
        return None
    row = get_entity(db, ENTITY_APPLICATION_CLAIM, _identity_claim_id(identity))
    return str(row.get("jobId")) if row else None


def most_recent_submit_attempt(db: Session, *, exclude_id: str | None = None) -> str | None:
    """The `submitAttemptedAt` timestamp of the most recent submit click
    across every job, or None if none has one yet.

    Backs the minimum-gap pacing in `submission_pacing.py`: consecutive
    submissions need to know how long ago the last one actually happened, and
    with thousands of job rows a full `list_entities` scan plus a Python
    max() would repeat the exact cost mistake `company_cap.py` had before it
    moved to a single indexed pass — so this resolves in SQL instead. ISO-8601
    sorts correctly as a plain string, so `MAX()` needs no date parsing.
    """
    from sqlalchemy import func

    stamp = json_field("$.submitAttemptedAt")
    query = db.query(func.max(stamp)).filter(
        EntityStore.entity_type == ENTITY_AUTOPILOT_JOB,
        stamp.isnot(None),
    )
    if exclude_id:
        query = query.filter(EntityStore.id != exclude_id)
    result = query.scalar()
    return str(result) if result else None


def _jobs_with_canonical_url(db: Session, target: str) -> list[dict[str, Any]]:
    """Every autopilot job whose application URL canonicalises to `target`.

    Runs on every SUBMITTED save. It used to try an exact-URL index lookup and,
    when that found no sibling (most submissions), load and decode every job row
    in Python to compare canonical URLs. The comparison now runs inside SQLite
    with the same Python function registered as a SQL function, so only the
    matching rows' payloads leave the database - identical matches, about a
    third of the cost. The exact-lookup shortcut is gone too: an exact twin
    used to stop the canonical comparison from ever running, so a sibling that
    differed only by a tracking query string was never retired.
    """
    from sqlalchemy import func

    driver_connection = db.connection().connection.driver_connection
    driver_connection.create_function(
        "careeros_canonical_url", 1, canonical_application_url, deterministic=True
    )
    canonical = func.careeros_canonical_url(
        json_field("$.applicationUrl")
    )
    rows = (
        db.query(EntityStore.payload)
        .filter(EntityStore.entity_type == ENTITY_AUTOPILOT_JOB, canonical == target)
        .all()
    )
    return [dict(payload) for (payload,) in rows]


def _url_identity(url: Any) -> str:
    """`application_identity` of a bare URL, for use as a SQL function."""
    return application_identity({"applicationUrl": url})


def _identity_expression(db: Session):
    """SQL for a job row's posting identity: the persisted field, else derived.

    Rows saved before `applicationIdentity` was persisted derive it on read from
    the URL (it is a pure function of it), so no migration is needed.
    """
    from sqlalchemy import func

    if "sqlite" in str(db.bind.url):
        driver_connection = db.connection().connection.driver_connection
        if hasattr(driver_connection, "create_function"):
            driver_connection.create_function("careeros_identity", 1, _url_identity, deterministic=True)
            return func.coalesce(
                json_field("$.applicationIdentity"),
                func.careeros_identity(json_field("$.applicationUrl")),
            )
    return json_field("$.applicationIdentity")


def list_submitted_duplicate_candidates(db: Session, job: dict[str, Any]) -> list[dict[str, Any]]:
    """SUBMITTED jobs that `find_duplicate_submission` could match `job` against.

    The runner checks every attempt against earlier submissions, which used to
    mean loading the whole job table and keeping the SUBMITTED rows - a cost
    that grew with every application ever sent. This narrows that in SQLite to
    the rows sharing the job's URL key or its (company, title) key, computed by
    the very functions `find_duplicate_submission` compares with, so any row it
    would match is returned and it still makes the final decision.
    """
    from sqlalchemy import and_, func, or_

    from app.services.application_assistant.ineligibility import (
        duplicate_field_key,
        duplicate_url_key,
    )

    driver_connection = db.connection().connection.driver_connection
    driver_connection.create_function("careeros_url_key", 1, duplicate_url_key, deterministic=True)
    driver_connection.create_function("careeros_field_key", 1, duplicate_field_key, deterministic=True)

    def field(path: str):
        return json_field(path)

    url = duplicate_url_key(job.get("applicationUrl"))
    company = duplicate_field_key(job.get("company"))
    title = duplicate_field_key(job.get("title"))
    matches = []
    if url:
        matches.append(func.careeros_url_key(field("$.applicationUrl")) == url)
    if company and title:
        matches.append(
            and_(
                func.careeros_field_key(field("$.company")) == company,
                func.careeros_field_key(field("$.title")) == title,
            )
        )
    conditions = [and_(field("$.status") == "SUBMITTED", or_(*matches))] if matches else []
    # The same ATS posting under another URL shape or title wording (#37). A
    # maybe-submitted record counts too: until it is resolved the employer may
    # already hold the application, and a late or missing Gmail confirmation is
    # never permission to send another.
    identity = ats_posting_identity(job)
    if identity:
        conditions.append(
            and_(
                field("$.status").in_(("SUBMITTED", "SUBMISSION_UNKNOWN")),
                _identity_expression(db) == identity,
            )
        )
    if not conditions:
        return []
    rows = (
        db.query(EntityStore.payload)
        .filter(EntityStore.entity_type == ENTITY_AUTOPILOT_JOB, or_(*conditions))
        .all()
    )
    return [dict(payload) for (payload,) in rows]


def close_duplicate_applications(db: Session, submitted_job: dict[str, Any]) -> list[str]:
    """Retire other records for a posting that has now been applied to.

    The same posting reaches the queue more than once (re-discovered in a later
    scrape, re-imported by hand, re-queued after an earlier attempt failed), and
    nothing deduplicated the queue by application URL. So submitting one record
    left its siblings sitting in QUEUED/NEEDS_REVIEW, and the posting still
    looked unsubmitted on the list the user works through - which is exactly how
    a manually-completed Okta application read as "not marked as submitted"
    while its own record said SUBMITTED all along.

    Only open statuses are touched; an already-terminal sibling is left alone.
    Returns the ids that were retired.
    """
    from sqlalchemy import func

    raw_url = submitted_job.get("applicationUrl")
    target = canonical_application_url(raw_url)
    if not target:
        return []
    submitted_id = submitted_job.get("id")
    retired: list[str] = []

    siblings = {str(other.get("id")): other for other in _jobs_with_canonical_url(db, target)}
    # The same ATS posting under another URL shape (a `?gh_jid=` employer
    # mirror of a boards.greenhouse.io URL) is the same posting too (#37).
    # Identity equality only, never fuzzy matching.
    identity = ats_posting_identity(submitted_job)
    if identity:
        for (payload,) in (
            db.query(EntityStore.payload)
            .filter(
                EntityStore.entity_type == ENTITY_AUTOPILOT_JOB,
                json_field("$.status").in_(_OPEN_AUTOPILOT_STATUSES),
                _identity_expression(db) == identity,
            )
            .all()
        ):
            siblings.setdefault(str(payload.get("id")), dict(payload))

    for other in siblings.values():
        if other.get("id") == submitted_id:
            continue
        if other.get("status") not in _OPEN_AUTOPILOT_STATUSES:
            continue
        other["previousStatus"] = other.get("status")
        # A duplicate of an application already sent is SKIPPED (#75); the
        # persistent block and ineligibilityReason keep every retry path off it.
        other["status"] = "SKIPPED"
        other["hasPersistentBlock"] = True
        other["ineligibilityReason"] = "DUPLICATE_APPLICATION"
        other["lastError"] = (
            f"Already applied to this posting (see {submitted_id})"
            if submitted_id
            else "Already applied to this posting"
        )
        other["updatedAt"] = now_iso()
        upsert_entity(db, ENTITY_AUTOPILOT_JOB, other)
        retired.append(str(other.get("id")))
    if retired:
        logger.info(
            "Retired %d duplicate application record(s) for %s", len(retired), target
        )
    return retired


def save_autopilot_job(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    if "id" not in payload:
        payload["id"] = new_id("apjob_")
    if "discoveredAt" not in payload:
        payload["discoveredAt"] = now_iso()
    # Persisted so post-submission duplicate checks can match the same posting
    # under another URL shape (#37). Set only at the claim step before, so a
    # record that was never attempted did not carry it.
    identity = application_identity(payload)
    if identity:
        payload["applicationIdentity"] = identity

    # A submitted application must not keep carrying the verdict of the attempt
    # that failed before it. Observed live: a DoorDash posting was blocked, then
    # submitted successfully on a retry, and the row ended up reading
    # status=SUBMITTED alongside "reCAPTCHA bot protection blocked the
    # submission" and hasPersistentBlock=true - so the card said submitted while
    # the panel explained why it could not be. The block flag is worse than
    # cosmetic: it keeps the job out of every retry path.
    #
    # This clears at the single funnel every submit path already goes through,
    # rather than at each of the five call sites.
    if payload.get("status") == "SUBMITTED":
        for stale in (
            "ineligibilityReason",
            "ineligibilityDetail",
            "lastError",
            "lastErrorType",
            "skipReason",
        ):
            payload.pop(stale, None)
        payload["hasPersistentBlock"] = False

    saved = upsert_entity(db, ENTITY_AUTOPILOT_JOB, payload)
    # Every path that marks a job submitted - the executor, the assisted-fill
    # hand-off, the "mark submitted" button, the inbox reconciler and the
    # submission watcher - funnels through here, so retiring duplicates at this
    # one point covers all of them instead of five separate call sites.
    if saved.get("status") == "SUBMITTED":
        try:
            close_duplicate_applications(db, saved)
        except Exception:
            logger.exception("Could not retire duplicates for %s", saved.get("id"))
        if saved.get("careerResumeId"):
            try:
                from app.services.career_compiler.versions import record_submission
                record_submission(str(saved["careerResumeId"]), str(saved.get("id") or ""),
                                  saved.get("answers") if isinstance(saved.get("answers"), dict) else None)
            except Exception:
                logger.exception("Could not record the applied outcome for %s", saved.get("careerResumeId"))
    _invalidate_autopilot_jobs_cache(db)
    return saved


def get_autopilot_job(db: Session, job_app_id: str) -> dict[str, Any] | None:
    return get_entity(db, ENTITY_AUTOPILOT_JOB, job_app_id)


def delete_autopilot_job(db: Session, job_app_id: str) -> bool:
    deleted = delete_entity(db, ENTITY_AUTOPILOT_JOB, job_app_id)
    _invalidate_autopilot_jobs_cache(db)
    return deleted



def list_autopilot_jobs(db: Session, status: str | None = None) -> list[dict[str, Any]]:
    """Autopilot jobs, newest first, optionally narrowed to one status.

    A status filter is pushed into SQLite so it resolves through
    ix_entities_status instead of loading every job for the type and comparing
    in Python. Same inputs, same ordering, same output - only the work changes.
    """
    if status:
        jobs = list_entities_by_json_equals(db, ENTITY_AUTOPILOT_JOB, "$.status", status)
    else:
        jobs = list_entities(db, ENTITY_AUTOPILOT_JOB)
    jobs.sort(key=lambda j: str(j.get("queuedAt") or j.get("discoveredAt") or ""), reverse=True)
    return jobs


def list_company_cap_counted_jobs(db: Session) -> list[dict[str, Any]]:
    """Only the jobs a company cap counts, so the per-job cap check reads ~5%
    of the table. Not enough for the cooldown, which counts every attempt."""
    return [job for status in sorted(COUNTED_STATUSES) for job in list_autopilot_jobs(db, status)]


def _display_names(rows: Any) -> dict[str, str]:
    """Map every spelling of a name to one display spelling, ignoring case.

    The same employer is stored as "Openai" and "openai" (or a title in two
    casings) depending on which source discovered it, and each spelling became
    its own entry in the company filter. The filter itself already matches case-
    insensitively, so the counts are merged under the most common spelling;
    on a tie, one with capitals beats all-lowercase.
    """
    spellings: dict[str, dict[str, int]] = {}
    for _status, name, count in rows:
        if name:
            variants = spellings.setdefault(name.casefold(), {})
            variants[name] = variants.get(name, 0) + count
    display: dict[str, str] = {}
    for variants in spellings.values():
        chosen = max(variants, key=lambda s: (variants[s], s != s.lower(), s))
        for spelling in variants:
            display[spelling] = chosen
    return display


#: Match-score floors the console offers; each gets a "queued at or above" count.
QUEUE_SCORE_FLOORS = (40, 50, 60, 70, 80, 90)


def _queue_score_floor_counts(db: Session) -> dict[str, Any]:
    """How many QUEUED jobs clear each match-score floor, in one SQL pass.

    A row counts as scored only when it carries a real score: a missing
    ``matchScore`` and the ``"unscored"`` placeholder (stored as 0.0) are both
    unscored, never a score of 0, so they appear in ``queueUnscored`` and in no
    floor bucket.
    """
    from sqlalchemy import text

    floor_columns = ", ".join(
        f"SUM(CASE WHEN scored = 1 AND score >= {floor} THEN 1 ELSE 0 END) AS f{floor}"
        for floor in QUEUE_SCORE_FLOORS
    )
    query = text(f"""
        SELECT
            SUM(scored) AS scored,
            SUM(1 - scored) AS unscored,
            {floor_columns}
        FROM (
            SELECT
                CAST(json_extract(payload, '$.matchScore') AS REAL) AS score,
                CASE
                    WHEN json_extract(payload, '$.matchScore') IS NOT NULL
                     AND COALESCE(json_extract(payload, '$.matchMethod'), '') != 'unscored'
                    THEN 1 ELSE 0
                END AS scored
            FROM entities
            WHERE entity_type = 'aa_autopilot_job'
              AND COALESCE(json_extract(payload, '$.status'), 'QUEUED') = 'QUEUED'
        )
    """)
    row = db.execute(query).fetchone()
    values = [int(v or 0) for v in row] if row else [0] * (2 + len(QUEUE_SCORE_FLOORS))
    return {
        "queueScored": values[0],
        "queueUnscored": values[1],
        "queueScoreFloors": {
            str(floor): values[2 + i] for i, floor in enumerate(QUEUE_SCORE_FLOORS)
        },
    }


def get_autopilot_status_company_stats(db: Session) -> dict[str, Any]:
    """Precomputed aggregated counts by status and company.

    Executes a single fast SQLite GROUP BY query instead of pulling and deserializing
    thousands of job payloads in Python.
    """
    from sqlalchemy import text

    query = text("""
        SELECT 
            json_extract(payload, '$.status') as status,
            TRIM(json_extract(payload, '$.company')) as company,
            COUNT(*) as count
        FROM entities 
        WHERE entity_type = 'aa_autopilot_job'
        GROUP BY status, company
    """)
    rows = db.execute(query).fetchall()
    company_display = _display_names(rows)

    status_counts: dict[str, int] = {}
    company_counts_by_status: dict[str, dict[str, int]] = {
        "all": {},
        "queued": {},
        "submitted": {},
        "review": {},
        "manual": {},
        "failed": {},
        "skipped": {},
        "ineligible": {},
        "rejected": {},
    }

    STATUS_MAP = {
        "QUEUED": "queued",
        "APPLYING": "queued",
        "SUBMITTED": "submitted",
        "NEEDS_REVIEW": "review",
        "STAGED": "review",
        "MANUAL_REVIEW": "manual",
        "FAILED": "failed",
        "SKIPPED": "skipped",
        "INELIGIBLE": "ineligible",
        "REJECTED": "rejected",
    }

    for st, comp, cnt in rows:
        st = st or "QUEUED"
        comp = company_display.get(comp, comp) if comp else "Unknown"
        status_counts[st] = status_counts.get(st, 0) + cnt

        # All
        company_counts_by_status["all"][comp] = company_counts_by_status["all"].get(comp, 0) + cnt

        # By UI bucket
        bucket = STATUS_MAP.get(st)
        if bucket:
            company_counts_by_status[bucket][comp] = company_counts_by_status[bucket].get(comp, 0) + cnt

        # By raw status code
        if st not in company_counts_by_status:
            company_counts_by_status[st] = {}
        company_counts_by_status[st][comp] = company_counts_by_status[st].get(comp, 0) + cnt

    title_query = text("""
        SELECT 
            json_extract(payload, '$.status') as status,
            TRIM(json_extract(payload, '$.title')) as title,
            COUNT(*) as count
        FROM entities 
        WHERE entity_type = 'aa_autopilot_job'
        GROUP BY status, title
    """)
    title_rows = db.execute(title_query).fetchall()
    title_display = _display_names(title_rows)

    title_counts_by_status: dict[str, dict[str, int]] = {
        "all": {},
        "queued": {},
        "submitted": {},
        "review": {},
        "manual": {},
        "failed": {},
        "skipped": {},
        "ineligible": {},
        "rejected": {},
    }

    for st, title_val, cnt in title_rows:
        st = st or "QUEUED"
        title_val = title_display.get(title_val, title_val) if title_val else "Unknown Role"

        title_counts_by_status["all"][title_val] = title_counts_by_status["all"].get(title_val, 0) + cnt
        bucket = STATUS_MAP.get(st)
        if bucket:
            title_counts_by_status[bucket][title_val] = title_counts_by_status[bucket].get(title_val, 0) + cnt
        if st not in title_counts_by_status:
            title_counts_by_status[st] = {}
        title_counts_by_status[st][title_val] = title_counts_by_status[st].get(title_val, 0) + cnt

    ui_counts = {
        "all": sum(status_counts.values()),
        "submitted": status_counts.get("SUBMITTED", 0),
        "queued": status_counts.get("QUEUED", 0) + status_counts.get("APPLYING", 0),
        "review": status_counts.get("NEEDS_REVIEW", 0) + status_counts.get("STAGED", 0),
        "manual": status_counts.get("MANUAL_REVIEW", 0),
        "failed": status_counts.get("FAILED", 0),
        "skipped": status_counts.get("SKIPPED", 0),
        "ineligible": status_counts.get("INELIGIBLE", 0),
        "rejected": status_counts.get("REJECTED", 0),
    }

    # Submitted-today / submitted-last-24h as a single cheap SQL aggregate,
    # so the dashboard never has to pull hundreds of full SUBMITTED job
    # payloads to the client just to count how many landed recently.
    # `date('now')` is UTC, which is not the day the person reading the
    # dashboard is living in: at 19:06 Pacific the UTC day has already rolled
    # over, so "submitted today" collapsed to 1 while 273 had gone out in the
    # last 24 hours. The API runs on the candidate's own machine, so SQLite's
    # 'localtime' is the right day boundary — and the stored timestamps are UTC
    # ISO strings, so both sides of the comparison have to be converted.
    today_query = text("""
        SELECT
            SUM(CASE WHEN date(ts, 'localtime') = date('now', 'localtime') THEN 1 ELSE 0 END) as today,
            SUM(CASE WHEN julianday('now') - julianday(ts) <= 1.0 THEN 1 ELSE 0 END) as last24h
        FROM (
            SELECT COALESCE(
                json_extract(payload, '$.submittedAt'),
                json_extract(payload, '$.updatedAt')
            ) as ts
            FROM entities
            WHERE entity_type = 'aa_autopilot_job'
              AND json_extract(payload, '$.status') = 'SUBMITTED'
              AND COALESCE(json_extract(payload, '$.duplicateSubmission'), 0) = 0
        )
        WHERE ts IS NOT NULL
    """)
    today_row = db.execute(today_query).fetchone()

    queue_scores = _queue_score_floor_counts(db)

    stats = {
        "statusCounts": status_counts,
        "uiCounts": ui_counts,
        "companyCountsByStatus": company_counts_by_status,
        "titleCountsByStatus": title_counts_by_status,
        "submittedToday": int(today_row[0] or 0) if today_row else 0,
        "submitted24h": int(today_row[1] or 0) if today_row else 0,
        **queue_scores,
    }
    try:
        set_kv(db, "autopilot_status_company_stats", stats)
    except Exception:
        pass
    return stats


def claim_job_lock(db: Session, job_app_id: str, worker_id: str, lease_seconds: int = 300) -> bool:
    """Take the lease on a job, or return False if another worker holds it.

    The claim is a single conditional UPDATE. It used to read the job, check
    lockedBy, then write in a separate statement - check-then-act, with a window
    in between where a second worker could read the same unlocked row and also
    decide it had won. Both would write their own lock and both would go on to
    submit, which on this system means applying twice to one posting.

    The window is invisible while concurrency is 1, but concurrency is a
    caller-supplied option, so the race was one config change away from being
    real. SQLite serialises writers, so a WHERE clause that re-checks the lock
    makes the claim atomic: exactly one UPDATE matches, and rowcount says who.
    """
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import func, or_, update

    now = now_iso()
    expires_at = (datetime.now(UTC) + timedelta(seconds=lease_seconds)).isoformat()

    locked_by = json_field("$.lockedBy")
    lock_expires = json_field("$.lockExpiresAt")

    statement = (
        update(EntityStore)
        .where(EntityStore.id == job_app_id)
        .where(EntityStore.entity_type == ENTITY_AUTOPILOT_JOB)
        .where(
            or_(
                locked_by.is_(None),          # never locked
                locked_by == "",              # lock explicitly released
                locked_by == worker_id,       # our own lease, being extended
                lock_expires.is_(None),       # locked without an expiry - stale
                lock_expires <= now,          # lease ran out (ISO-8601 sorts)
            )
        )
        .values(
            payload=func.json_set(
                EntityStore.payload,
                "$.lockedBy", worker_id,
                "$.lockedAt", now,
                "$.lockExpiresAt", expires_at,
            )
        )
        .execution_options(synchronize_session=False)
    )

    result = db.execute(statement)
    if not result.rowcount:
        return False
    db.flush()
    _invalidate_autopilot_jobs_cache(db)
    return True


def release_job_lock(db: Session, job_app_id: str, worker_id: str) -> bool:
    job = get_autopilot_job(db, job_app_id)
    if not job:
        return False
    if job.get("lockedBy") == worker_id:
        job["lockedBy"] = None
        job["lockedAt"] = None
        job["lockExpiresAt"] = None
        upsert_entity(db, ENTITY_AUTOPILOT_JOB, job)
        return True
    return False


def _canonical_url_key(url: str) -> str:
    """Normalize a job application URL to a stable dedup key.

    Strips tracking params, lowercases the netloc, and trims trailing slashes
    so ``https://Company.com/jobs/123?utm_source=foo`` and
    ``https://company.com/jobs/123`` resolve to the same key.
    """
    if not url or not url.strip():
        return ""
    from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

    _TRACKING = frozenset({
        "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
        "ref", "referer", "referrer", "gclid", "fbclid", "msclkid", "source",
        "trk", "gh_src", "lever-source",
    })
    parsed = urlparse(url.strip())
    query = parse_qs(parsed.query, keep_blank_values=True)
    clean_query = {k: v for k, v in query.items() if k.lower() not in _TRACKING}
    return urlunparse((
        parsed.scheme,
        parsed.netloc.lower(),
        parsed.path.rstrip("/"),
        parsed.params,
        urlencode(clean_query, doseq=True),
        "",
    ))


def _composite_job_key(company: str, title: str, app_url: str = "") -> str:
    """Deterministic key from company + title + canonical URL."""
    norm_c = re.sub(r"(inc|llc|corp|corporation|ltd|co)\b", "", company.lower(), flags=re.IGNORECASE)
    norm_c = re.sub(r"[^\w]", "", norm_c).strip()
    norm_t = re.sub(r"[^\w\s]", "", title.lower())
    norm_t = re.sub(r"\s+", " ", norm_t).strip()
    clean_url = _canonical_url_key(app_url)
    if clean_url:
        from urllib.parse import urlparse
        p = urlparse(clean_url)
        url_part = f"{p.netloc}{p.path}".rstrip("/") + (f"?{p.query}" if p.query else "")
        return f"{norm_c}::{norm_t}::{url_part}"
    return f"{norm_c}::{norm_t}"


def is_duplicate_application(
    db: Session,
    company: str,
    title: str,
    application_url: str = "",
    *,
    exclude_statuses: tuple[str, ...] = (),
) -> tuple[bool, dict[str, Any] | None]:
    """Check whether a job has already been submitted / queued / staged.

    Returns ``(is_dup, existing_job_or_None)``.

    No status is excluded by default: a job already SUBMITTED, in review,
    MANUAL_REVIEW, INELIGIBLE, or SKIPPED must not be silently re-created as a
    "new" job by discovery or a manual enqueue. To retry a job the operator
    already has a verdict on, requeue the *existing* row (`/autopilot/
    requeue-bucket`, `/autopilot/reprocess-skipped`, etc.) rather than
    creating a duplicate — those endpoints are unaffected by this default.
    """
    all_jobs = list_entities(db, ENTITY_AUTOPILOT_JOB)

    # Build lookup sets
    new_url_key = _canonical_url_key(application_url)
    new_composite = _composite_job_key(company, title, application_url)

    for existing in all_jobs:
        ex_status = (existing.get("status") or "").upper()
        if ex_status in exclude_statuses:
            continue

        # URL-based match (highest signal)
        if new_url_key:
            ex_url = _canonical_url_key(existing.get("applicationUrl") or "")
            if ex_url and ex_url == new_url_key:
                return True, existing

        # Composite key match (company + title + URL path)
        ex_composite = _composite_job_key(
            existing.get("company") or "",
            existing.get("title") or "",
            existing.get("applicationUrl") or "",
        )
        if new_composite and new_composite == ex_composite:
            return True, existing

    return False, None


def is_strict_duplicate_processed(
    db: Session,
    company: str,
    title: str,
    posting_date: str | None,
    application_url: str,
    exclude_id: str | None = None,
) -> tuple[bool, dict[str, Any] | None, str]:
    """Check whether a job is already processed in ANY status under strict matching.

    Strict rules require matching:
    1. company (casefold normalized)
    2. title (casefold normalized)
    3. posting date (if present on both, must match; if neither has date, they match)
    4. canonical application URL

    Already processed statuses: SUBMITTED, SUBMISSION_UNKNOWN, MANUAL_REVIEW,
    NEEDS_REVIEW, STAGED, INELIGIBLE, FAILED, SKIPPED.

    Returns (is_dup, matching_job, reason_string).
    """
    PROCESSED_STATUSES = {
        "SUBMITTED",
        # A posting one record may already have applied to is not a posting a
        # second record may freely try. Until the unknown one is resolved, this
        # employer may already hold the candidate's application.
        "SUBMISSION_UNKNOWN",
        "MANUAL_REVIEW",
        "NEEDS_REVIEW",
        "STAGED",
        "INELIGIBLE",
        "FAILED",
        "SKIPPED",
    }
    all_jobs = list_entities(db, ENTITY_AUTOPILOT_JOB)
    target_url = canonical_application_url(application_url)
    target_company = re.sub(r"[^\w]", "", str(company or "").lower())
    target_title = re.sub(r"[^\w\s]", "", str(title or "").lower()).strip()
    target_date = str(posting_date or "").strip()[:10].lower()

    if not target_company or not target_title or not target_url:
        return False, None, ""

    for existing in all_jobs:
        ex_id = existing.get("id")
        if exclude_id and ex_id == exclude_id:
            continue
        ex_status = (existing.get("status") or "").upper()
        if ex_status not in PROCESSED_STATUSES:
            continue

        ex_company = re.sub(r"[^\w]", "", str(existing.get("company") or "").lower())
        if ex_company != target_company:
            continue

        ex_title = re.sub(r"[^\w\s]", "", str(existing.get("title") or "").lower()).strip()
        if ex_title != target_title:
            continue

        ex_url = canonical_application_url(existing.get("applicationUrl") or existing.get("url") or "")
        if not ex_url or ex_url != target_url:
            continue

        ex_date = str(existing.get("postingDate") or existing.get("datePosted") or "").strip()[:10].lower()
        if target_date and ex_date and target_date != ex_date:
            continue

        reason = f"Already processed in status {ex_status} (strict match: company, title, postingDate, url)"
        return True, existing, reason

    return False, None, ""


