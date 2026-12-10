"""JazzHR JobSourceAdapter implementation (ported from Zapply)."""

from __future__ import annotations

import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Any
from urllib.parse import quote

import httpx

from app.services.job_discover.sources.base import JobSourceAdapter, NormalizedJob

_PORTAL_LINK_RE = re.compile(
    r'<a[^>]+href=["\']([^"\']*\/apply\/([A-Za-z0-9]+)\/([^"\'?#]+))["\'][^>]*>([\s\S]*?)<\/a>',
    re.IGNORECASE,
)
_PORTAL_LOC_RE = re.compile(r"<li[^>]*>\s*([^<]+,\s*[A-Za-z]{2,}[^<]*)<\/li>", re.IGNORECASE)
_URL_JOB_ID_RE = re.compile(r"\/apply\/([A-Za-z0-9]+)", re.IGNORECASE)


def _normalize_slug(board_slug: str) -> str:
    cleaned = board_slug.strip()
    cleaned = re.sub(r"^https?:\/\/", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\.applytojob\.com.*$", "", cleaned, flags=re.IGNORECASE)
    return cleaned.split("/")[0] if cleaned else ""


class JazzHRSource(JobSourceAdapter):
    """Ingest jobs from JazzHR XML feed with applytojob.com HTML portal fallback."""

    id = "jazzhr"
    name = "JazzHR"
    source_type = "ats"
    priority = 95

    def supports(self, source_type: str, config: dict[str, Any] | None = None) -> bool:
        return source_type.lower() in {"jazzhr", "jazz"}

    def _parse_xml_feed(
        self,
        xml_text: str,
        slug: str,
        company: str,
        company_name: str,
        compiled_patterns: list[Any],
    ) -> list[NormalizedJob]:
        from app.services.job_discover.scraper_service import matches_title, strip_html

        safe_xml = re.sub(r"<!DOCTYPE[^>]*>|<!ENTITY[^>]*>", "", xml_text, flags=re.IGNORECASE)
        root = ET.fromstring(safe_xml)
        jobs: list[NormalizedJob] = []

        for idx, elem in enumerate(root.findall(".//job")):
            title = (elem.findtext("title") or "").strip()
            if not title:
                continue
            if compiled_patterns and not matches_title(title, compiled_patterns):
                continue

            url = (elem.findtext("url") or "").strip()
            url_id_match = _URL_JOB_ID_RE.search(url)
            job_id = (
                (elem.findtext("id") or "").strip()
                or (url_id_match.group(1) if url_id_match else "")
                or f"{slug}_{idx}"
            )
            department = (elem.findtext("department") or "").strip()
            city = (elem.findtext("city") or "").strip()
            state = (elem.findtext("state") or "").strip()
            country = (elem.findtext("country") or "").strip()
            location = ", ".join(part for part in (city, state, country) if part)
            raw_desc = elem.findtext("description") or ""
            apply_url = url or f"https://{slug}.applytojob.com/apply/{job_id}"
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
                    city=city,
                    state=state,
                    country=country or "US",
                    remote=is_remote,
                    hybrid=is_hybrid,
                    remote_status="REMOTE" if is_remote else ("HYBRID" if is_hybrid else "ONSITE"),
                    department=department,
                    source_url=apply_url,
                    apply_url=apply_url,
                    description=strip_html(raw_desc) if raw_desc else "",
                    source="jazzhr",
                    source_type="ats",
                    source_priority=95,
                    source_quality=95,
                    extraction_method="jazzhr_xml_feed",
                    provenance_sources=["jazzhr"],
                )
            )
        return jobs

    def _parse_portal_html(
        self,
        html: str,
        slug: str,
        company: str,
        company_name: str,
        compiled_patterns: list[Any],
    ) -> list[NormalizedJob]:
        from app.services.job_discover.scraper_service import matches_title, strip_html

        seen: dict[str, NormalizedJob] = {}
        for match in _PORTAL_LINK_RE.finditer(html):
            href = match.group(1)
            job_id = match.group(2)
            title = re.sub(r"\s+", " ", strip_html(match.group(4))).strip()
            if not title or job_id in seen:
                continue
            if compiled_patterns and not matches_title(title, compiled_patterns):
                continue

            window_after = html[match.start() : min(len(html), match.start() + 500)]
            loc_match = _PORTAL_LOC_RE.search(window_after)
            location = strip_html(loc_match.group(1)).strip() if loc_match else ""
            apply_url = (
                href
                if href.startswith("http")
                else f"https://{slug}.applytojob.com{'' if href.startswith('/') else '/'}{href}"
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
                source="jazzhr",
                source_type="ats",
                source_priority=95,
                source_quality=95,
                extraction_method="jazzhr_portal_html",
                provenance_sources=["jazzhr"],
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
        raw_slug = str(config.get("slug") or config.get("boardId") or company)
        slug = _normalize_slug(raw_slug)
        if not slug:
            self.record_failure("Missing JazzHR board slug")
            return []
        company_name = str(config.get("company_name") or slug.replace("-", " ").title())

        # Primary: XML feed
        feed_url = f"https://app.jazz.co/feeds/export/jobs/{quote(slug, safe='')}"
        xml_resp = await self.execute_request(
            client,
            feed_url,
            headers={"Accept": "application/xml,text/xml,*/*"},
            timeout=20.0,
        )
        if xml_resp and xml_resp.status_code == 200:
            try:
                jobs = self._parse_xml_feed(xml_resp.text, slug, company, company_name, compiled_patterns)
                if jobs:
                    self.record_success(len(jobs), (time.perf_counter() - start_time) * 1000)
                    return jobs
            except ET.ParseError:
                pass

        # Fallback: applytojob.com HTML portal
        portal_url = f"https://{slug}.applytojob.com/apply"
        html_resp = await self.execute_request(
            client,
            portal_url,
            headers={"Accept": "text/html,*/*"},
            timeout=20.0,
        )
        if not html_resp or html_resp.status_code != 200:
            self.record_failure(f"HTTP {html_resp.status_code if html_resp else 'No response'}")
            return []

        try:
            jobs = self._parse_portal_html(html_resp.text, slug, company, company_name, compiled_patterns)
            self.record_success(len(jobs), (time.perf_counter() - start_time) * 1000)
            return jobs
        except Exception as exc:
            self.record_failure(exc)
            return []
