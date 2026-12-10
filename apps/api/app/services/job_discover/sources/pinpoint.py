"""Pinpoint JobSourceAdapter implementation (ported from Zapply)."""

from __future__ import annotations

import time
from datetime import datetime
from typing import Any

import httpx

from app.services.job_discover.sources.base import JobSourceAdapter, NormalizedJob


class PinpointSource(JobSourceAdapter):
    """Ingest jobs from Pinpoint public JSON API: https://{slug}.pinpointhq.com/postings.json."""

    id = "pinpoint"
    name = "Pinpoint"
    source_type = "ats"
    priority = 95

    async def fetch_jobs(
        self,
        client: httpx.AsyncClient,
        company: str,
        config: dict[str, Any],
        compiled_patterns: list[Any],
        cutoff: datetime,
        role_keys: list[str] | None = None,
    ) -> list[NormalizedJob]:
        from app.services.job_discover.scraper_service import is_recent, matches_title, s, strip_html

        start_time = time.perf_counter()
        slug = str(config.get("slug") or config.get("boardId") or company).strip()
        url = f"https://{slug}.pinpointhq.com/postings.json"

        resp = await self.execute_request(
            client,
            url,
            headers={"Accept": "application/json"},
            timeout=20.0,
        )
        if not resp or resp.status_code != 200:
            self.record_failure(f"HTTP {resp.status_code if resp else 'No response'}")
            return []

        try:
            payload = resp.json()
            raw_postings = payload.get("data", []) if isinstance(payload, dict) else []
            jobs: list[NormalizedJob] = []
            company_name = str(config.get("company_name") or company.replace("-", " ").title())

            for p in raw_postings:
                if not isinstance(p, dict):
                    continue
                title = s(p.get("title", ""))
                ts = s(p.get("updated_at") or p.get("created_at") or "")
                if not title:
                    continue
                if compiled_patterns and not matches_title(title, compiled_patterns):
                    continue
                if ts and not is_recent(ts, cutoff):
                    continue

                workplace = s(p.get("workplace_type") or p.get("workplace_type_text") or "")
                loc = p.get("location") if isinstance(p.get("location"), dict) else {}
                base_loc = s(loc.get("name")) or ", ".join(
                    part for part in (s(loc.get("city")), s(loc.get("province"))) if part
                )
                is_remote = "remote" in f"{workplace} {base_loc} {title}".lower()
                is_hybrid = "hybrid" in f"{workplace} {base_loc} {title}".lower()
                location = (
                    f"Remote · {base_loc}"
                    if (is_remote and base_loc and "remote" not in base_loc.lower())
                    else (base_loc or ("Remote" if is_remote else ""))
                )
                remote_status = "REMOTE" if is_remote else ("HYBRID" if is_hybrid else "ONSITE")

                job_meta = p.get("job") if isinstance(p.get("job"), dict) else {}
                dept_obj = job_meta.get("department") if isinstance(job_meta.get("department"), dict) else {}
                department = s(dept_obj.get("name", ""))
                job_id = s(p.get("id", ""))
                source_url = s(p.get("url", ""))
                apply_url = s(p.get("application_url")) or source_url

                jobs.append(
                    NormalizedJob(
                        id=f"{company}:{job_id or title}",
                        external_id=job_id,
                        company=company,
                        company_name=company_name,
                        title=title,
                        location=location,
                        locations=[location] if location else [],
                        remote=is_remote,
                        hybrid=is_hybrid,
                        remote_status=remote_status,
                        workplace_type=workplace,
                        department=department,
                        source_url=source_url,
                        apply_url=apply_url,
                        description=strip_html(s(p.get("description", ""))) if p.get("description") else "",
                        first_published=s(p.get("created_at", "")),
                        updated_at=ts,
                        salary_range=s(p.get("compensation", "")),
                        source="pinpoint",
                        source_type="ats",
                        source_priority=95,
                        source_quality=95,
                        extraction_method="pinpoint_json_api",
                        provenance_sources=["pinpoint"],
                    )
                )

            duration = (time.perf_counter() - start_time) * 1000
            self.record_success(len(jobs), duration)
            return jobs
        except Exception as exc:
            self.record_failure(exc)
            return []
