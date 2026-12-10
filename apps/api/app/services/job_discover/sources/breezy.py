"""BreezyHR JobSourceAdapter implementation (ported from Zapply)."""

from __future__ import annotations

import re
import time
from datetime import datetime
from typing import Any

import httpx

from app.services.job_discover.sources.base import JobSourceAdapter, NormalizedJob


def _parse_salary_bounds(salary_str: str) -> tuple[float | None, float | None]:
    if not salary_str:
        return None, None
    nums = [
        float(n.replace(",", ""))
        for n in re.findall(r"\b\d{2,3}(?:,\d{3})+\b|\b\d{5,6}\b", salary_str)
    ]
    if len(nums) >= 2:
        return min(nums[:2]), max(nums[:2])
    if len(nums) == 1:
        return nums[0], None
    return None, None


class BreezySource(JobSourceAdapter):
    """Ingest jobs from BreezyHR public JSON feed: https://{slug}.breezy.hr/json."""

    id = "breezy"
    name = "BreezyHR"
    source_type = "ats"
    priority = 95

    def supports(self, source_type: str, config: dict[str, Any] | None = None) -> bool:
        return source_type.lower() in {"breezy", "breezyhr"}

    async def fetch_jobs(
        self,
        client: httpx.AsyncClient,
        company: str,
        config: dict[str, Any],
        compiled_patterns: list[Any],
        cutoff: datetime,
        role_keys: list[str] | None = None,
    ) -> list[NormalizedJob]:
        from app.services.job_discover.scraper_service import is_recent, matches_title, s

        start_time = time.perf_counter()
        slug = str(config.get("slug") or config.get("boardId") or company).strip()
        url = f"https://{slug}.breezy.hr/json"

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
            postings = resp.json()
            if not isinstance(postings, list):
                self.record_success(0, (time.perf_counter() - start_time) * 1000)
                return []

            jobs: list[NormalizedJob] = []
            for p in postings:
                if not isinstance(p, dict):
                    continue
                title = s(p.get("name", ""))
                ts = s(p.get("published_date", ""))
                if not title:
                    continue
                if compiled_patterns and not matches_title(title, compiled_patterns):
                    continue
                if ts and not is_recent(ts, cutoff):
                    continue

                loc = p.get("location") if isinstance(p.get("location"), dict) else {}
                state_obj = loc.get("state") if isinstance(loc.get("state"), dict) else {}
                country_obj = loc.get("country") if isinstance(loc.get("country"), dict) else {}
                base_loc = s(loc.get("name")) or ", ".join(
                    part for part in (s(loc.get("city")), s(state_obj.get("name")), s(country_obj.get("name"))) if part
                )
                is_remote = bool(loc.get("is_remote")) or ("remote" in f"{base_loc} {title}".lower())
                is_hybrid = "hybrid" in f"{base_loc} {title}".lower()
                location = f"Remote · {base_loc}" if (loc.get("is_remote") and base_loc and "remote" not in base_loc.lower()) else (base_loc or ("Remote" if is_remote else ""))
                remote_status = "REMOTE" if is_remote else ("HYBRID" if is_hybrid else "ONSITE")

                raw_url = s(p.get("url", "")).rstrip("/")
                job_id = s(p.get("id") or p.get("friendly_id") or "")
                friendly_id = s(p.get("friendly_id") or job_id)
                apply_url = f"{raw_url}/apply" if raw_url else f"https://{slug}.breezy.hr/p/{friendly_id}/apply"
                source_url = raw_url or f"https://{slug}.breezy.hr/p/{friendly_id}"

                company_obj = p.get("company") if isinstance(p.get("company"), dict) else {}
                company_name = s(company_obj.get("name")) or config.get("company_name") or company.replace("-", " ").title()
                salary_str = s(p.get("salary", ""))
                salary_min, salary_max = _parse_salary_bounds(salary_str)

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
                        department=s(p.get("department", "")),
                        source_url=source_url,
                        apply_url=apply_url,
                        updated_at=ts,
                        first_published=ts,
                        salary_range=salary_str,
                        salary_min=salary_min,
                        salary_max=salary_max,
                        source="breezy",
                        source_type="ats",
                        source_priority=95,
                        source_quality=95,
                        extraction_method="breezy_json_api",
                        provenance_sources=["breezy"],
                        source_metadata={"friendly_id": friendly_id},
                    )
                )

            duration = (time.perf_counter() - start_time) * 1000
            self.record_success(len(jobs), duration)
            return jobs
        except Exception as exc:
            self.record_failure(exc)
            return []
