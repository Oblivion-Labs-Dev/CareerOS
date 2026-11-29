"""Ranked Japan (ranked.jp) public sitemap + JSON-LD job board adapter."""

from __future__ import annotations

import asyncio
import json
import re
import time
from datetime import UTC, datetime
from html import unescape
from typing import Any
from urllib.parse import urlparse

import httpx

from app.services.job_discover.sources.base import (
    JobSourceAdapter,
    NormalizedJob,
    SourceRole,
)

RANKEDJP_SITEMAP_URL = "https://ranked.jp/sitemap-jobs.xml"

_LOC_RE = re.compile(r"<loc>(.*?)</loc>")
_JSON_LD_RE = re.compile(
    r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
    re.DOTALL | re.IGNORECASE,
)
_ANCHOR_TAG_RE = re.compile(r"<a\b([^>]+)>", re.IGNORECASE)
_CLASS_ATTR_RE = re.compile(r'\bclass\s*=\s*["\']([^"\']+)["\']', re.IGNORECASE)
_HREF_ATTR_RE = re.compile(r'\bhref\s*=\s*["\']([^"\']+)["\']', re.IGNORECASE)
_ENG_SLUG_RE = re.compile(
    r"\b(software|engineer|backend|front[\s\-]?end|full[\s\-]?stack|ai|ml|"
    r"machine[\s\-]?learning|data|platform|infrastructure|devops|sre|cloud|"
    r"security|developer|architect|robotics)\b",
    re.IGNORECASE,
)


def _is_external_employer_url(url: str) -> bool:
    raw = (url or "").strip()
    if not raw.startswith(("http://", "https://")):
        return False
    host = (urlparse(raw).netloc or "").lower()
    if not host:
        return False
    return host != "ranked.jp" and not host.endswith(".ranked.jp")


def _extract_job_posting_ld(html: str) -> dict[str, Any] | None:
    for match in _JSON_LD_RE.finditer(html):
        raw_json = match.group(1).strip()
        if not raw_json:
            continue
        try:
            parsed = json.loads(raw_json)
        except (TypeError, ValueError):
            continue
        queue: list[Any] = [parsed]
        while queue:
            node = queue.pop(0)
            if isinstance(node, list):
                queue.extend(node)
            elif isinstance(node, dict):
                node_type = node.get("@type")
                is_jp = (
                    node_type == "JobPosting"
                    or (isinstance(node_type, list) and "JobPosting" in node_type)
                )
                if is_jp:
                    return node
                if isinstance(node.get("@graph"), list):
                    queue.extend(node["@graph"])
    return None


def _extract_primary_apply_url(html: str) -> str:
    """Read only the primary ``hosted-job-apply`` anchor, ignoring sidebar links."""
    for match in _ANCHOR_TAG_RE.finditer(html):
        attrs = match.group(1)
        class_m = _CLASS_ATTR_RE.search(attrs)
        if not class_m or "hosted-job-apply" not in class_m.group(1):
            continue
        href_m = _HREF_ATTR_RE.search(attrs)
        if not href_m:
            continue
        href = unescape(href_m.group(1)).strip()
        if _is_external_employer_url(href):
            return href
    return ""


def _extract_location_from_ld(job_location: Any) -> str:
    items = job_location if isinstance(job_location, list) else [job_location]
    parts: list[str] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        addr = item.get("address") if isinstance(item.get("address"), dict) else {}
        locality = str(addr.get("addressLocality") or "").strip()
        region = str(addr.get("addressRegion") or "").strip()
        country = addr.get("addressCountry")
        if isinstance(country, dict):
            country = country.get("name") or ""
        country_s = str(country or "").strip()
        loc = ", ".join(p for p in (locality, region, country_s) if p)
        if loc and loc not in parts:
            parts.append(loc)
    joined = "; ".join(parts).strip()
    if not joined:
        return "Tokyo, Japan"
    if "japan" not in joined.lower():
        return f"{joined}, Japan"
    return joined


def parse_rankedjp_job_html(html: str, page_url: str) -> dict[str, Any] | None:
    """Parse one ranked.jp job detail HTML page into a normalized dict."""
    if not html:
        return None
    posting = _extract_job_posting_ld(html)
    if not posting:
        return None

    title = unescape(str(posting.get("title") or "")).strip()
    if not title:
        return None

    org = posting.get("hiringOrganization")
    company_name = ""
    if isinstance(org, dict):
        company_name = unescape(str(org.get("name") or "")).strip()
    elif isinstance(org, str):
        company_name = unescape(org).strip()
    if not company_name:
        return None

    apply_url = _extract_primary_apply_url(html)
    location_str = _extract_location_from_ld(posting.get("jobLocation"))
    emp_type = posting.get("employmentType")
    if isinstance(emp_type, list):
        emp_type = ", ".join(str(x) for x in emp_type if x)

    return {
        "title": title,
        "company_name": company_name,
        "location": location_str,
        "apply_url": apply_url,
        "page_url": page_url,
        "date_posted": str(posting.get("datePosted") or "").strip(),
        "description": str(posting.get("description") or "").strip(),
        "employment_type": str(emp_type or "Full-time").strip(),
    }


def _select_rankedjp_urls(sitemap_xml: str, max_pages: int) -> list[str]:
    if max_pages <= 0:
        return []
    sw_urls = [
        url
        for url in _LOC_RE.findall(sitemap_xml or "")
        if "/software-and-it-jobs/" in url or "/engineering-and-infrastructure-jobs/" in url
    ]
    prioritized: list[str] = []
    rest: list[str] = []
    for url in sw_urls:
        slug = url.rstrip("/").rsplit("/", 1)[-1].replace("-", " ")
        if _ENG_SLUG_RE.search(slug):
            prioritized.append(url)
        else:
            rest.append(url)
    return (prioritized + rest)[:max_pages]


class RankedJpSource(JobSourceAdapter):
    """Ingest Japan tech roles from ranked.jp public sitemap and JSON-LD pages."""

    id = "rankedjp"
    name = "Ranked Japan"
    role = SourceRole.AGGREGATOR
    source_type = "public_html"
    priority = 78
    supports_incremental_sync = True

    def supports(self, source_type: str, config: dict[str, Any] | None = None) -> bool:
        return source_type.lower() in ("rankedjp", "ranked-jp", "ranked_jp")

    async def fetch_jobs(
        self,
        client: httpx.AsyncClient,
        company: str = "all",
        config: dict[str, Any] | None = None,
        compiled_patterns: list[Any] | None = None,
        cutoff: datetime | None = None,
        role_keys: list[str] | None = None,
    ) -> list[NormalizedJob]:
        from app.services.job_discover.scraper_service import is_recent, matches_title, strip_html

        started = time.perf_counter()
        cfg = config or {}
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }
        sitemap_url = str(cfg.get("sitemapUrl") or RANKEDJP_SITEMAP_URL)
        max_pages = int(cfg.get("maxPages") or 200)

        sm_resp = await self.execute_request(client, sitemap_url, headers=headers, timeout=15.0)
        if not sm_resp or sm_resp.status_code != 200:
            self.record_failure(f"HTTP {sm_resp.status_code if sm_resp else 'no response'}")
            return []

        target_urls = _select_rankedjp_urls(sm_resp.text, max_pages=max_pages)
        if not target_urls:
            self.record_success(0, (time.perf_counter() - started) * 1000)
            return []

        sem = asyncio.Semaphore(15)

        async def _fetch_one(url: str) -> dict[str, Any] | None:
            async with sem:
                resp = await self.execute_request(client, url, headers=headers, timeout=8.0)
                if not resp or resp.status_code != 200:
                    return None
                return parse_rankedjp_job_html(resp.text, url)

        parsed_rows = await asyncio.gather(*(_fetch_one(u) for u in target_urls), return_exceptions=True)

        candidates: list[NormalizedJob] = []
        seen_keys: set[str] = set()
        for parsed in parsed_rows:
            if not isinstance(parsed, dict):
                continue
            title = parsed["title"]
            if compiled_patterns and not matches_title(title, compiled_patterns):
                continue
            date_posted = parsed.get("date_posted") or ""
            if cutoff and date_posted and not is_recent(date_posted, cutoff):
                continue

            company_name = parsed["company_name"]
            comp_slug = re.sub(r"[^a-z0-9]+", "-", company_name.lower()).strip("-") or "ranked-employer"
            page_url = parsed["page_url"]
            slug = page_url.rstrip("/").rsplit("/", 1)[-1]
            dedup_key = parsed.get("apply_url") or slug
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)

            apply_url = parsed.get("apply_url") or ""
            loc = parsed["location"]
            is_remote = "remote" in loc.lower()
            is_hybrid = "hybrid" in loc.lower()
            candidates.append(
                NormalizedJob(
                    id=f"rankedjp:{slug}",
                    external_id=slug,
                    company=comp_slug,
                    company_name=company_name,
                    title=title,
                    location=loc,
                    locations=[loc],
                    country="JP",
                    remote=is_remote,
                    hybrid=is_hybrid,
                    remote_status="REMOTE" if is_remote else ("HYBRID" if is_hybrid else "UNKNOWN"),
                    employment_type=parsed.get("employment_type") or "Full-time",
                    source_url=page_url,
                    apply_url=apply_url,
                    canonical_url=apply_url or page_url,
                    description=strip_html(parsed.get("description") or ""),
                    updated_at=date_posted or datetime.now(UTC).isoformat(),
                    first_published=date_posted,
                    source="rankedjp",
                    source_type="public_html",
                    source_priority=self.priority,
                    source_quality=self.priority,
                    extraction_method="rankedjp_jsonld",
                    provenance_sources=["rankedjp"],
                    source_metadata={
                        "listingUrl": page_url,
                        "directApplyUrl": apply_url,
                    },
                )
            )

        await self._resolve_redirect_links(client, candidates)
        await self._resolve_missing_ats_urls(candidates)

        applyable = [j for j in candidates if _is_external_employer_url(j.apply_url)]
        duration = (time.perf_counter() - started) * 1000
        self.record_success(len(applyable), duration)
        return applyable

    @staticmethod
    async def _resolve_redirect_links(
        client: httpx.AsyncClient, jobs: list[NormalizedJob]
    ) -> None:
        from app.services.job_discover.redirect_resolver import is_redirector, resolve_all

        to_resolve = [j.apply_url for j in jobs if j.apply_url and is_redirector(j.apply_url)]
        if not to_resolve:
            return
        resolved = await resolve_all(client, to_resolve)
        for job in jobs:
            final = resolved.get(job.apply_url)
            if final and final != job.apply_url:
                job.source_metadata["redirectedFrom"] = job.apply_url
                job.apply_url = final
                job.canonical_url = final

    @staticmethod
    async def _resolve_missing_ats_urls(jobs: list[NormalizedJob]) -> None:
        missing = [j for j in jobs if not _is_external_employer_url(j.apply_url)]
        if not missing:
            return

        from app.services.job_discover.aggregator_resolve import resolve_by_company_and_title

        def _resolve_all() -> dict[str, dict[str, Any]]:
            out: dict[str, dict[str, Any]] = {}
            for job in missing:
                hit = resolve_by_company_and_title(job.company_name, job.title)
                if hit and hit.get("applicationUrl"):
                    out[job.id] = hit
            return out

        try:
            resolved = await asyncio.to_thread(_resolve_all)
        except Exception:
            return

        for job in missing:
            hit = resolved.get(job.id)
            if not hit:
                continue
            resolved_url = str(hit["applicationUrl"]).strip()
            job.apply_url = resolved_url
            job.canonical_url = resolved_url
            job.source_metadata["resolvedVia"] = hit.get("source") or "ats_lookup"
