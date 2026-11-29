"""Japan Dev public SSR job board adapter for CareerOS Japan discovery."""

from __future__ import annotations

import asyncio
import json
import re
import time
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse

import httpx

from app.services.job_discover.sources.base import (
    JobSourceAdapter,
    NormalizedJob,
    SourceRole,
)

JAPANDEV_JOBS_URL = "https://japan-dev.com/jobs"
JAPANDEV_SITEMAP_URL = "https://japan-dev.com/cdn/sitemaps/sitemap.xml"
_NUXT_DATA_RE = re.compile(
    r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>',
    re.DOTALL | re.IGNORECASE,
)
_LOC_TAG_RE = re.compile(r"<loc>(.*?)</loc>")


def _resolve_nuxt_value(data: list[Any], val: Any, *, max_depth: int = 5, depth: int = 0) -> Any:
    """Resolve Nuxt 3 ``__NUXT_DATA__`` integer index references recursively."""
    if depth >= max_depth:
        return val
    # Guard against bool because isinstance(True, int) is True in Python.
    if isinstance(val, int) and not isinstance(val, bool):
        if 0 <= val < len(data):
            return _resolve_nuxt_value(data, data[val], max_depth=max_depth, depth=depth + 1)
        return val
    if isinstance(val, dict):
        return {
            k: _resolve_nuxt_value(data, v, max_depth=max_depth, depth=depth + 1)
            for k, v in val.items()
        }
    if isinstance(val, list):
        return [
            _resolve_nuxt_value(data, v, max_depth=max_depth, depth=depth + 1)
            for v in val
        ]
    return val


def parse_japandev_nuxt_html(html: str) -> list[dict[str, Any]]:
    """Extract structured job hit dicts from a japan-dev.com SSR HTML page."""
    if not html:
        return []
    match = _NUXT_DATA_RE.search(html)
    if not match:
        return []
    try:
        data = json.loads(match.group(1))
    except (TypeError, ValueError):
        return []
    if not isinstance(data, list):
        return []

    for item in data:
        if isinstance(item, dict) and "nbHits" in item and "hits" in item:
            hits_raw = item.get("hits")
            if isinstance(hits_raw, int) and not isinstance(hits_raw, bool) and 0 <= hits_raw < len(data):
                hits_raw = data[hits_raw]
            if not isinstance(hits_raw, list):
                return []
            out: list[dict[str, Any]] = []
            for entry in hits_raw:
                resolved = _resolve_nuxt_value(data, entry)
                if isinstance(resolved, dict) and resolved.get("title"):
                    out.append(resolved)
            return out
    return []


def parse_japandev_detail_nuxt_html(html: str) -> dict[str, Any] | None:
    """Extract the single job dict (including ``application_url``) from a detail page."""
    if not html:
        return None
    match = _NUXT_DATA_RE.search(html)
    if not match:
        return None
    try:
        data = json.loads(match.group(1))
    except (TypeError, ValueError):
        return None
    if not isinstance(data, list):
        return None

    for item in data:
        if isinstance(item, dict) and "application_url" in item and "title" in item:
            resolved = _resolve_nuxt_value(data, item)
            if isinstance(resolved, dict) and resolved.get("title"):
                return resolved
    return None


def _normalize_japandev_location(raw_location: Any) -> str:
    loc = str(raw_location or "").strip()
    if not loc:
        return "Tokyo, Japan"
    if "japan" not in loc.lower():
        return f"{loc}, Japan"
    return loc


def _remote_status_from_level(remote_level: Any, location_str: str) -> tuple[bool, bool, str]:
    level = str(remote_level or "").lower()
    loc_low = location_str.lower()
    if level == "remote_level_full" or "full remote" in level:
        return True, False, "REMOTE"
    if level == "remote_level_partial" or "hybrid" in loc_low:
        return False, True, "HYBRID"
    if level == "remote_level_none":
        return False, False, "ONSITE"
    is_remote = "remote" in loc_low
    is_hybrid = "hybrid" in loc_low
    status = "REMOTE" if is_remote else ("HYBRID" if is_hybrid else "UNKNOWN")
    return is_remote, is_hybrid, status


def _is_direct_employer_url(url: str) -> bool:
    raw = (url or "").strip()
    if not raw.startswith(("http://", "https://")):
        return False
    host = (urlparse(raw).netloc or "").lower()
    if not host:
        return False
    return host != "japan-dev.com" and not host.endswith(".japan-dev.com")


class JapanDevSource(JobSourceAdapter):
    """Ingest English-friendly Japan tech jobs from japan-dev.com public SSR data."""

    id = "japandev"
    name = "Japan Dev"
    role = SourceRole.AGGREGATOR
    source_type = "public_html"
    priority = 80
    supports_incremental_sync = True

    def supports(self, source_type: str, config: dict[str, Any] | None = None) -> bool:
        return source_type.lower() in ("japandev", "japan-dev", "japan_dev")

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
        target_url = str(cfg.get("url") or JAPANDEV_JOBS_URL)
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        }

        resp = await self.execute_request(client, target_url, headers=headers, timeout=20.0)
        if not resp or resp.status_code != 200:
            self.record_failure(f"HTTP {resp.status_code if resp else 'no response'}")
            return []

        hits = parse_japandev_nuxt_html(resp.text)
        seen_slugs = {
            str(h.get("slug") or "").strip()
            for h in hits
            if isinstance(h, dict) and h.get("slug")
        }

        if cfg.get("crawlSitemap", True):
            max_sitemap = int(cfg.get("maxSitemapPages") or 240)
            sitemap_hits = await self._fetch_sitemap_details(
                client, headers=headers, seen_slugs=seen_slugs, max_pages=max_sitemap
            )
            hits.extend(sitemap_hits)

        candidates: list[NormalizedJob] = []
        seen_keys: set[str] = set()

        for item in hits:
            normalized = self._hit_to_normalized_job(
                item,
                seen_keys=seen_keys,
                compiled_patterns=compiled_patterns,
                cutoff=cutoff,
                matches_title=matches_title,
                is_recent=is_recent,
                strip_html=strip_html,
            )
            if normalized is not None:
                candidates.append(normalized)

        await self._resolve_redirect_links(client, candidates)
        await self._resolve_missing_ats_urls(candidates)

        applyable = [j for j in candidates if _is_direct_employer_url(j.apply_url)]
        duration = (time.perf_counter() - started) * 1000
        self.record_success(len(applyable), duration)
        return applyable

    async def _fetch_sitemap_details(
        self,
        client: httpx.AsyncClient,
        *,
        headers: dict[str, str],
        seen_slugs: set[str],
        max_pages: int,
    ) -> list[dict[str, Any]]:
        if max_pages <= 0:
            return []
        sm_resp = await self.execute_request(
            client, JAPANDEV_SITEMAP_URL, headers=headers, timeout=15.0
        )
        if not sm_resp or sm_resp.status_code != 200:
            return []

        detail_urls: list[str] = []
        for url in _LOC_TAG_RE.findall(sm_resp.text):
            if "/jobs/" not in url:
                continue
            slug = url.rstrip("/").rsplit("/", 1)[-1]
            if not slug or slug in seen_slugs:
                continue
            detail_urls.append(url)
            if len(detail_urls) >= max_pages:
                break

        if not detail_urls:
            return []

        sem = asyncio.Semaphore(12)

        async def _fetch_one(url: str) -> dict[str, Any] | None:
            async with sem:
                resp = await self.execute_request(client, url, headers=headers, timeout=10.0)
                if not resp or resp.status_code != 200:
                    return None
                return parse_japandev_detail_nuxt_html(resp.text)

        results = await asyncio.gather(*(_fetch_one(u) for u in detail_urls), return_exceptions=True)
        return [item for item in results if isinstance(item, dict)]

    def _hit_to_normalized_job(
        self,
        item: dict[str, Any],
        *,
        seen_keys: set[str],
        compiled_patterns: list[Any] | None,
        cutoff: datetime | None,
        matches_title: Any,
        is_recent: Any,
        strip_html: Any,
    ) -> NormalizedJob | None:
        title = str(item.get("title") or "").strip()
        if not title:
            return None
        if compiled_patterns and not matches_title(title, compiled_patterns):
            return None

        ts = str(item.get("updated_at") or item.get("published_at") or item.get("created_at") or "").strip()
        if cutoff and not is_recent(ts, cutoff):
            return None

        company_obj = item.get("company") if isinstance(item.get("company"), dict) else {}
        company_name = str(
            item.get("company_name") or company_obj.get("name") or company_obj.get("slug") or ""
        ).strip()
        if not company_name:
            return None

        slug = str(item.get("slug") or item.get("id") or "").strip()
        comp_slug = str(company_obj.get("slug") or company_name.lower().replace(" ", "-")).strip()
        dedup_key = slug or f"{comp_slug}:{title.lower()}"
        if dedup_key in seen_keys:
            return None
        seen_keys.add(dedup_key)

        raw_apply = str(item.get("application_url") or "").strip()
        if raw_apply.lower() == "none":
            raw_apply = ""
        listing_url = (
            f"https://japan-dev.com/jobs/{comp_slug}/{slug}"
            if comp_slug and slug
            else JAPANDEV_JOBS_URL
        )
        direct_url = raw_apply if _is_direct_employer_url(raw_apply) else ""

        location_str = _normalize_japandev_location(item.get("location"))
        is_remote, is_hybrid, remote_status = _remote_status_from_level(
            item.get("remote_level"), location_str
        )

        desc_parts = []
        for field_name in ("intro", "details", "requirements"):
            raw_part = item.get(field_name)
            if raw_part:
                cleaned = strip_html(str(raw_part))
                if cleaned:
                    desc_parts.append(cleaned)
        description = "\n\n".join(desc_parts)

        pub_ts = str(item.get("published_at") or item.get("created_at") or ts or "")
        upd_ts = str(item.get("updated_at") or pub_ts)

        return NormalizedJob(
            id=f"japandev:{slug or comp_slug}",
            external_id=str(item.get("id") or slug),
            company=comp_slug,
            company_name=company_name,
            title=title,
            location=location_str,
            locations=[location_str],
            country="JP",
            remote=is_remote,
            hybrid=is_hybrid,
            remote_status=remote_status,
            employment_type=str(item.get("employment_type") or "Full-time"),
            seniority=str(item.get("seniority_level") or "MID").upper(),
            source_url=listing_url,
            apply_url=direct_url,
            canonical_url=direct_url or listing_url,
            description=description,
            updated_at=upd_ts or datetime.now(UTC).isoformat(),
            first_published=pub_ts,
            source="japandev",
            source_type="public_html",
            source_priority=self.priority,
            source_quality=self.priority,
            extraction_method="japandev_nuxt",
            sponsorship_mention=bool(item.get("sponsors_visas")),
            provenance_sources=["japandev"],
            source_metadata={
                "japaneseLevel": str(item.get("japanese_level") or ""),
                "sponsorsVisas": bool(item.get("sponsors_visas")),
                "directApplyUrl": direct_url,
                "listingUrl": listing_url,
            },
        )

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
        missing = [j for j in jobs if not _is_direct_employer_url(j.apply_url)]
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
