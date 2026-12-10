"""Jobvite JobSourceAdapter implementation (ported from Zapply)."""

from __future__ import annotations

import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Any
from urllib.parse import quote

import httpx

from app.services.job_discover.sources.base import JobSourceAdapter, NormalizedJob

_EID_PATTERNS = [
    re.compile(r"""companyEId\s*[:=]\s*['"]([A-Za-z0-9_-]{5,})['"]""", re.IGNORECASE),
    re.compile(r"CompanyJobs\/Xml\.aspx\?c=([A-Za-z0-9_-]{5,})", re.IGNORECASE),
    re.compile(r"""data-company-eid=["']([A-Za-z0-9_-]{5,})["']""", re.IGNORECASE),
    re.compile(r'"companyId"\s*:\s*"([A-Za-z0-9_-]{5,})"', re.IGNORECASE),
]
_HTML_JOB_LINK_RE = re.compile(
    r'<a[^>]+href=["\']([^"\']*\/job\/([A-Za-z0-9_-]+)[^"\']*)["\'][^>]*>([\s\S]*?)<\/a>',
    re.IGNORECASE,
)
_HTML_LOC_RE = re.compile(
    r'class=["\'][^"\']*jv-job-list-location[^"\']*["\'][^>]*>([\s\S]*?)<\/(?:td|div|span)>',
    re.IGNORECASE,
)


def _extract_company_eid(html: str) -> str | None:
    for pat in _EID_PATTERNS:
        m = pat.search(html)
        if m and m.group(1):
            return m.group(1)
    return None


class JobviteSource(JobSourceAdapter):
    """Ingest jobs from Jobvite XML feed (`app.jobvite.com/CompanyJobs/Xml.aspx`) with HTML fallback."""

    id = "jobvite"
    name = "Jobvite"
    source_type = "ats"
    priority = 95

    def _parse_xml(
        self,
        xml_text: str,
        clean_slug: str,
        company: str,
        company_name: str,
        compiled_patterns: list[Any],
        cutoff: datetime,
    ) -> list[NormalizedJob]:
        from app.services.job_discover.scraper_service import is_recent, matches_title, strip_html

        safe_xml = re.sub(r"<!DOCTYPE[^>]*>|<!ENTITY[^>]*>", "", xml_text, flags=re.IGNORECASE)
        root = ET.fromstring(safe_xml)
        jobs: list[NormalizedJob] = []

        for elem in root.findall(".//job"):
            job_id = (elem.findtext("id") or "").strip()
            title = (elem.findtext("title") or "").strip()
            if not job_id or not title:
                continue
            if compiled_patterns and not matches_title(title, compiled_patterns):
                continue
            date_str = (elem.findtext("date") or "").strip()
            if date_str and not is_recent(date_str, cutoff):
                continue

            category = (elem.findtext("category") or "").strip()
            location = (elem.findtext("location") or "").strip()
            raw_desc = elem.findtext("description") or ""
            detail_url = (elem.findtext("detail-url") or "").strip()
            apply_url = (
                (elem.findtext("apply-url") or "").strip()
                or detail_url
                or f"https://jobs.jobvite.com/{clean_slug}/job/{job_id}"
            )
            combined = f"{location} {title}".lower()
            is_remote = "remote" in combined
            is_hybrid = "hybrid" in combined

            jobs.append(
                NormalizedJob(
                    id=f"{company}:{job_id}",
                    external_id=job_id,
                    company=company,
                    company_name=company_name,
                    title=title,
                    location=location,
                    locations=[location] if location else [],
                    remote=is_remote,
                    hybrid=is_hybrid,
                    remote_status="REMOTE" if is_remote else ("HYBRID" if is_hybrid else "ONSITE"),
                    department=category,
                    source_url=detail_url or apply_url,
                    apply_url=apply_url,
                    description=strip_html(raw_desc) if raw_desc else "",
                    first_published=date_str,
                    updated_at=date_str,
                    source="jobvite",
                    source_type="ats",
                    source_priority=95,
                    source_quality=95,
                    extraction_method="jobvite_xml_feed",
                    provenance_sources=["jobvite"],
                )
            )
        return jobs

    def _parse_html(
        self,
        html: str,
        clean_slug: str,
        company: str,
        company_name: str,
        compiled_patterns: list[Any],
    ) -> list[NormalizedJob]:
        from app.services.job_discover.scraper_service import matches_title, strip_html

        seen: dict[str, NormalizedJob] = {}
        for match in _HTML_JOB_LINK_RE.finditer(html):
            href = match.group(1)
            job_id = match.group(2)
            title = re.sub(r"\s+", " ", strip_html(match.group(3))).strip()
            if not title or job_id in seen:
                continue
            if compiled_patterns and not matches_title(title, compiled_patterns):
                continue

            window_after = html[match.start() : min(len(html), match.start() + 600)]
            loc_match = _HTML_LOC_RE.search(window_after)
            location = re.sub(r"\s+", " ", strip_html(loc_match.group(1))).strip() if loc_match else ""
            apply_url = (
                href
                if href.startswith("http")
                else f"https://jobs.jobvite.com{'' if href.startswith('/') else '/'}{href}"
            )
            combined = f"{location} {title}".lower()
            is_remote = "remote" in combined
            is_hybrid = "hybrid" in combined

            seen[job_id] = NormalizedJob(
                id=f"{company}:{job_id}",
                external_id=job_id,
                company=company,
                company_name=company_name,
                title=title,
                location=location,
                locations=[location] if location else [],
                remote=is_remote,
                hybrid=is_hybrid,
                remote_status="REMOTE" if is_remote else ("HYBRID" if is_hybrid else "ONSITE"),
                source_url=apply_url,
                apply_url=apply_url,
                source="jobvite",
                source_type="ats",
                source_priority=95,
                source_quality=95,
                extraction_method="jobvite_html",
                provenance_sources=["jobvite"],
            )
        return list(seen.values())

    async def fetch_jobs(
        self,
        client: httpx.AsyncClient,
        company: str,
        config: dict[str, Any],
        compiled_patterns: list[Any],
        cutoff: datetime,
        role_keys: list[str] | None = None,
    ) -> list[NormalizedJob]:
        start_time = time.perf_counter()
        raw_slug = str(config.get("slug") or config.get("boardId") or company).strip()
        clean_slug = re.sub(r"^https?:\/\/jobs\.jobvite\.com\/", "", raw_slug, flags=re.IGNORECASE).split("/")[0]
        if not clean_slug:
            self.record_failure("Missing Jobvite board slug")
            return []

        company_name = str(config.get("company_name") or re.sub(r"^eid:", "", clean_slug, flags=re.IGNORECASE).replace("-", " ").title())
        company_eid: str | None = str(config.get("companyEId") or "").strip() or None
        html_fallback: list[NormalizedJob] = []

        if not company_eid and clean_slug.lower().startswith("eid:"):
            company_eid = clean_slug[4:].strip()
        elif not company_eid:
            for path in (
                f"https://jobs.jobvite.com/{clean_slug}/jobs",
                f"https://jobs.jobvite.com/{clean_slug}",
            ):
                resp = await self.execute_request(
                    client,
                    path,
                    headers={"Accept": "text/html,application/xhtml+xml,*/*"},
                    timeout=20.0,
                )
                if not resp or resp.status_code != 200:
                    continue
                company_eid = _extract_company_eid(resp.text)
                html_fallback = self._parse_html(resp.text, clean_slug, company, company_name, compiled_patterns)
                if company_eid or html_fallback:
                    break

        if company_eid:
            xml_url = f"https://app.jobvite.com/CompanyJobs/Xml.aspx?c={quote(company_eid, safe='')}"
            xml_resp = await self.execute_request(
                client,
                xml_url,
                headers={"Accept": "application/xml,text/xml,*/*"},
                timeout=20.0,
            )
            if xml_resp and xml_resp.status_code == 200:
                try:
                    parsed = self._parse_xml(xml_resp.text, clean_slug, company, company_name, compiled_patterns, cutoff)
                    if parsed:
                        self.record_success(len(parsed), (time.perf_counter() - start_time) * 1000)
                        return parsed
                except ET.ParseError:
                    pass

        if html_fallback:
            self.record_success(len(html_fallback), (time.perf_counter() - start_time) * 1000)
            return html_fallback

        if not company_eid:
            self.record_failure(f"Could not resolve Jobvite listings or companyEId for '{raw_slug}'")
            return []

        self.record_success(0, (time.perf_counter() - start_time) * 1000)
        return []
