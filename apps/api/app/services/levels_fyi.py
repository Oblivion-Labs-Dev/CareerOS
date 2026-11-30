"""Levels.fyi pay lookup for a job, via the free Levels.fyi MCP server.

The server speaks MCP over streamable HTTP; a plain JSON-RPC ``tools/call``
POST works without a session or sign-in (free tier, ~20 calls/minute per
network). Results are cached in memory so reopening a job costs nothing.
Unknown stays unknown: if any step can't be resolved we return ``no_data``
with the reason, never a guessed number.
"""

from __future__ import annotations

import json
import re
import threading
import time
from typing import Any

import httpx

MCP_URL = "https://mcp.levels.fyi/"
CACHE_TTL_SECONDS = 24 * 3600
_HEADERS = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}

# Ordered: the first matching pattern wins, so specific roles precede generic ones.
_JOB_FAMILIES: list[tuple[str, str]] = [
    (r"engineering manager|manager,? software", "software-engineering-manager"),
    (r"product manager|\bpm\b", "product-manager"),
    (r"data scien", "data-scientist"),
    (r"designer|\bux\b", "product-designer"),
    (r"engineer|developer|\bswe\b|\bsde\b|programmer", "software-engineer"),
]
_SENIORITY = ["distinguished", "principal", "staff", "senior", "junior"]


class LevelsFyiError(RuntimeError):
    pass


def job_family_for(title: str) -> str | None:
    lowered = (title or "").lower()
    for pattern, slug in _JOB_FAMILIES:
        if re.search(pattern, lowered):
            return slug
    return None


def seniority_for(title: str) -> str | None:
    lowered = (title or "").lower()
    if re.search(r"\bsr\.?\b", lowered):
        lowered += " senior"
    for word in _SENIORITY:
        if word in lowered:
            return word
    return None


def pick_level(levels: list[dict[str, Any]], seniority: str | None) -> dict[str, Any] | None:
    """The company level whose name matches the title's seniority, else None."""
    if not seniority:
        return None
    stronger = _SENIORITY[: _SENIORITY.index(seniority)]
    for level in levels:
        name = f"{level.get('level', '')} {level.get('secondaryLevelName') or ''}".lower()
        if seniority in name and not any(word in name for word in stronger):
            return level
    return None


def location_query(location: str) -> str | None:
    """First concrete place in a posting's location, e.g. 'Seattle' from 'Seattle, WA; Remote'."""
    for part in re.split(r"[;|/]|\bor\b", location or ""):
        city = part.split(",")[0].strip()
        if city and not re.fullmatch(r"(?i)remote|hybrid|on-?site|united states|usa|us|multiple locations", city):
            return city
    return None


class LevelsFyiClient:
    def __init__(self, transport: httpx.BaseTransport | None = None, timeout: float = 20.0) -> None:
        self._http = httpx.Client(transport=transport, timeout=timeout)
        self._cache: dict[tuple, tuple[float, dict[str, Any]]] = {}
        self._lock = threading.Lock()
        self._next_id = 0

    def call(self, name: str, arguments: dict[str, Any]) -> Any:
        self._next_id += 1
        payload = {"jsonrpc": "2.0", "id": self._next_id, "method": "tools/call",
                   "params": {"name": name, "arguments": arguments}}
        try:
            response = self._http.post(MCP_URL, headers=_HEADERS, json=payload)
        except httpx.HTTPError as exc:
            raise LevelsFyiError(f"Levels.fyi unreachable: {exc}") from exc
        if response.status_code == 429:
            raise LevelsFyiError("Levels.fyi rate limit reached; try again in a minute")
        if response.status_code >= 400:
            raise LevelsFyiError(f"Levels.fyi returned HTTP {response.status_code}")
        body = response.text
        if "data:" in body:  # SSE framing: the JSON-RPC message is the last data line
            lines = [line[5:].strip() for line in body.splitlines() if line.startswith("data:")]
            body = lines[-1] if lines else ""
        try:
            message = json.loads(body)
        except ValueError as exc:
            raise LevelsFyiError("Levels.fyi sent an unreadable response") from exc
        if "error" in message:
            raise LevelsFyiError(f"Levels.fyi error: {message['error'].get('message', 'unknown')}")
        result = message.get("result") or {}
        text = "".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")
        if result.get("isError"):
            raise LevelsFyiError(text.strip() or "Levels.fyi tool failed")
        try:
            return json.loads(text)
        except ValueError:
            return text

    def _first_slug(self, tool: str, text: str) -> dict[str, Any] | None:
        found = self.call(tool, {"searchText": text})
        return found[0] if isinstance(found, list) and found else None

    def pay_for_job(self, company: str, title: str, location: str) -> dict[str, Any]:
        key = ((company or "").strip().lower(), (title or "").strip().lower(), (location or "").strip().lower())
        with self._lock:
            hit = self._cache.get(key)
            if hit and time.time() - hit[0] < CACHE_TTL_SECONDS:
                return hit[1]
        result = self._lookup(company, title, location)
        if result["status"] != "error":  # errors (rate limit, outage) are retried next time
            with self._lock:
                self._cache[key] = (time.time(), result)
        return result

    def _lookup(self, company: str, title: str, location: str) -> dict[str, Any]:
        base: dict[str, Any] = {"source": "levels.fyi", "company": company, "title": title}
        family = job_family_for(title)
        if not company or not family:
            return {**base, "status": "no_data", "reason": "Role type not covered by Levels.fyi lookup"}
        try:
            match = self._first_slug("search-companies", company)
            if not match:
                return {**base, "status": "no_data", "reason": "Company not found on Levels.fyi"}
            slug = match["slug"]
            place = location_query(location)
            loc = self._first_slug("search-locations", place) if place else None
            if loc and loc.get("type") == "city" and loc.get("parent"):
                loc = loc["parent"]  # metro areas have far more data than single cities
            loc_slug = (loc or {}).get("slug") or "united-states"
            loc_name = (loc or {}).get("displayValue") or "United States"
            data = self.call("get-salaries-by-company-level",
                             {"jobFamilySlug": family, "locationSlug": loc_slug, "companySlugs": [slug]})
        except LevelsFyiError as exc:
            return {**base, "status": "error", "reason": str(exc)}
        companies = data.get("companies") if isinstance(data, dict) else None
        levels = (companies or [{}])[0].get("levels") or []
        url = f"https://www.levels.fyi/companies/{slug}/salaries/{family}"
        common = {**base, "companySlug": slug, "jobFamily": family, "location": loc_name, "url": url}
        if not levels:
            return {**common, "status": "no_data", "reason": f"No {family.replace('-', ' ')} pay data for this company and area"}
        level = pick_level(levels, seniority_for(title))
        if level:
            return {**common, "status": "ok", "level": level.get("level"),
                    "levelName": level.get("secondaryLevelName"),
                    "median": level.get("medianTotalCompensation"),
                    "p10": level.get("p10TotalCompensation"), "p90": level.get("p90TotalCompensation")}
        lows = [lv["p10TotalCompensation"] for lv in levels if lv.get("p10TotalCompensation")]
        highs = [lv["p90TotalCompensation"] for lv in levels if lv.get("p90TotalCompensation")]
        return {**common, "status": "ok", "level": None, "levelName": None, "median": None,
                "p10": min(lows) if lows else None, "p90": max(highs) if highs else None,
                "levels": len(levels)}


_client: LevelsFyiClient | None = None


def get_client() -> LevelsFyiClient:
    global _client
    if _client is None:
        _client = LevelsFyiClient()
    return _client
