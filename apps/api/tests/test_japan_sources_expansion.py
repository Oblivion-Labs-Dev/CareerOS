"""Regression tests for Japan source expansion, multi-office flattening, and gh_jid dedup."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.routers.api import JobDiscoverScrapePayload
from app.services.application_assistant.job_filter_ranker import (
    DEFAULT_MAX_POST_AGE_DAYS,
    UNAPPLYABLE_LISTING_HOSTS,
    default_max_post_age_days,
    evaluate_hard_filters,
)
from app.services.application_assistant.persistence import (
    _canonical_url_key,
    _composite_job_key,
)
from app.services.application_assistant.queue_preprocessor import (
    DEFAULT_SCRAPE_LOOKBACK_HOURS,
    JAPAN_SCRAPE_LOOKBACK_HOURS,
    _scrape_lookback_hours,
)
from app.services.job_discover.scraper_service import (
    _as_job_dicts,
    compile_role_patterns,
    flatten_ashby,
    flatten_greenhouse,
    flatten_lever,
    matches_title,
)
from app.services.job_discover.sources._vendored_jobspy import INDEED_API_HEADERS
from app.services.job_discover.sources.indeed import IndeedSource
from app.services.job_discover.sources.japandev import (
    JapanDevSource,
    parse_japandev_nuxt_html,
)
from app.services.job_discover.sources.linkedin import LinkedInSource
from app.services.job_discover.store import MAX_SCRAPE_HOURS, clamp_scrape_hours


def test_canonical_url_key_preserves_gh_jid_and_ashby_jid_and_strips_tracking() -> None:
    u1 = "https://databricks.com/company/careers/open-positions/job?gh_jid=8741922002&utm_source=indeed&gh_src=abc"
    u2 = "https://databricks.com/company/careers/open-positions/job?gh_jid=8569392002&fbclid=xyz"
    k1 = _canonical_url_key(u1)
    k2 = _canonical_url_key(u2)

    assert k1 != k2
    assert "gh_jid=8741922002" in k1
    assert "gh_jid=8569392002" in k2
    assert "utm_source" not in k1
    assert "gh_src" not in k1
    assert "fbclid" not in k2

    a1 = _canonical_url_key("https://example.com/careers?ashby_jid=111&utm_medium=cpc")
    a2 = _canonical_url_key("https://example.com/careers?ashby_jid=222")
    assert a1 != a2
    assert "ashby_jid=111" in a1

    ck1 = _composite_job_key("Databricks", "Forward Deployed Engineer (Full-stack)", u1)
    ck2 = _composite_job_key("Databricks", "Forward Deployed Engineer (Full-stack)", u2)
    assert ck1 != ck2


def test_multioffice_flattening_passes_japan_filter(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")

    gh_job = flatten_greenhouse(
        {
            "id": 12345,
            "title": "Senior Software Engineer",
            "location": {"name": "San Francisco, CA"},
            "offices": [{"name": "Tokyo Office", "location": "Tokyo, Japan"}],
            "absolute_url": "https://boards.greenhouse.io/acme/jobs/12345",
        },
        "Acme",
    )
    ashby_job = flatten_ashby(
        {
            "id": "uuid-1",
            "title": "Applied AI Engineer",
            "location": "San Francisco, CA",
            "secondaryLocations": [{"location": "Tokyo, Japan"}],
            "jobUrl": "https://jobs.ashbyhq.com/OpenAI/uuid-1",
        },
        "OpenAI Corp",
        slug="openai",
    )
    lever_job = flatten_lever(
        {
            "id": "lever-1",
            "text": "Platform Engineer",
            "categories": {
                "location": "London, UK",
                "allLocations": ["London, UK", "Tokyo, Japan"],
            },
            "hostedUrl": "https://jobs.lever.co/woven-by-toyota/lever-1",
        },
        "Woven",
    )

    assert "Tokyo, Japan" in gh_job["locations"]
    assert ashby_job["url"] == "https://jobs.ashbyhq.com/OpenAI/uuid-1"
    assert "Tokyo, Japan" in ashby_job["locations"]
    assert "Tokyo, Japan" in lever_job["locations"]

    filtered = _as_job_dicts([gh_job, ashby_job, lever_job])
    assert len(filtered) == 3


def test_indeed_japan_mode_and_us_default(monkeypatch: pytest.MonkeyPatch) -> None:
    captured_requests: list[dict] = []

    class FakeResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self) -> dict:
            return self._payload

    def _fake_payload(what_query: str) -> dict:
        if "Senior Software Engineer" not in what_query:
            return {"data": {"jobSearch": {"results": [], "pageInfo": {}}}}
        return {
            "data": {
                "jobSearch": {
                    "pageInfo": {},
                    "results": [
                        {
                            "job": {
                                "key": "jp-ats-1",
                                "title": "Senior Software Engineer",
                                "employer": {"name": "Rapyuta Robotics"},
                                "location": {
                                    "countryCode": "JP",
                                    "formatted": {"short": "千代田区", "long": "千代田区"},
                                },
                                "recruit": {"viewJobUrl": "https://apply.workable.com/j/ABC123"},
                                "description": {"html": "<p>Build robotics cloud systems</p>"},
                            }
                        },
                        {
                            "job": {
                                "key": "jp-indeed-drop",
                                "title": "Senior Software Engineer",
                                "employer": {"name": "Indeed Listing Only"},
                                "location": {
                                    "countryCode": "JP",
                                    "formatted": {"short": "Tokyo", "long": "Tokyo"},
                                },
                                "recruit": {"viewJobUrl": "https://jp.indeed.com/job/se-123"},
                            }
                        },
                    ],
                }
            }
        }

    async def fake_execute(self, client, url, method="GET", headers=None, json_data=None, **kwargs):
        captured_requests.append({"headers": dict(headers or {}), "query": (json_data or {}).get("query", "")})
        return FakeResp(200, _fake_payload((json_data or {}).get("query", "")))

    monkeypatch.setattr(IndeedSource, "execute_request", fake_execute)

    # 1. Japan mode
    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    jp_jobs = asyncio.run(IndeedSource().fetch_jobs(client=None))
    assert len(jp_jobs) == 1
    assert jp_jobs[0].apply_url == "https://apply.workable.com/j/ABC123"
    assert jp_jobs[0].location == "千代田区, Japan"
    assert jp_jobs[0].country == "JP"
    assert all(req["headers"].get("indeed-co") == "JP" for req in captured_requests)
    assert all(req["headers"].get("indeed-locale") == "en-JP" for req in captured_requests)
    assert any('where: "Tokyo"' in req["query"] for req in captured_requests)
    assert any('where: "Japan"' in req["query"] for req in captured_requests)
    # Must never mutate module-level constant headers
    assert "indeed-co" not in INDEED_API_HEADERS
    assert INDEED_API_HEADERS["indeed-locale"] == "en-US"

    # 2. US default mode unchanged
    captured_requests.clear()
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    us_jobs = asyncio.run(IndeedSource().fetch_jobs(client=None, config={"searchTerms": ["Senior Software Engineer"]}))
    assert len(captured_requests) == 1
    assert 'where: "United States"' in captured_requests[0]["query"]
    assert "indeed-co" not in captured_requests[0]["headers"]
    assert us_jobs[0].country == "JP"  # came from payload countryCode


def test_linkedin_japan_mode_and_us_default(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict] = []

    async def fake_fetch_page(self, client, search_term, location, hours_old, start):
        calls.append({"term": search_term, "location": location, "start": start})
        return []

    async def fake_google(client, jobs):
        return None

    async def fake_ats(jobs):
        return None

    monkeypatch.setattr(LinkedInSource, "_fetch_page", fake_fetch_page)
    monkeypatch.setattr(LinkedInSource, "_upgrade_to_ats_postings", staticmethod(fake_ats))
    monkeypatch.setattr(LinkedInSource, "_upgrade_residue_via_google", staticmethod(fake_google))

    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    asyncio.run(LinkedInSource().fetch_jobs(client=None))
    assert all(c["location"] == "Japan" for c in calls)
    assert any(c["term"] == "AI Engineer" for c in calls)

    calls.clear()
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    asyncio.run(LinkedInSource().fetch_jobs(client=None))
    assert all(c["location"] == "United States" for c in calls)
    assert not any(c["term"] == "AI Engineer" for c in calls)


def test_japandev_nuxt_parsing_and_resolution(monkeypatch: pytest.MonkeyPatch) -> None:
    recent_iso = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    nuxt_array = [
        {"algoliaState": 1},                                    # 0
        {"nbHits": 3, "hits": 2},                               # 1
        [3, 7, 11],                                             # 2 hits list
        {"id": 101, "title": 4, "slug": 5, "location": 6,       # 3 direct Ashby job
         "application_url": 14, "company": 15, "remote_level": 16,
         "sponsors_visas": True, "japanese_level": 17, "updated_at": 18,
         "intro": 19, "details": 20, "requirements": 21},
        "Senior Backend Engineer",                              # 4
        "omakase-sr-backend",                                   # 5
        "Tokyo",                                                # 6
        {"id": 102, "title": 8, "slug": 9, "location": 10,      # 7 needs company+title ATS fallback
         "application_url": None, "company": 22, "remote_level": 23,
         "sponsors_visas": True, "japanese_level": 17, "updated_at": 18},
        "Security Engineer",                                    # 8
        "zeals-security-eng",                                   # 9
        "Shibuya",                                              # 10
        {"id": 103, "title": 12, "slug": 13, "location": 6,     # 11 unresolvable -> dropped
         "application_url": None, "company": 24, "remote_level": 23,
         "sponsors_visas": True, "japanese_level": 17, "updated_at": 18},
        "Full Stack Engineer",                                  # 12
        "mystery-fullstack",                                    # 13
        "https://jobs.ashbyhq.com/tinkermode/abc-123",          # 14
        {"name": "MODE", "slug": "mode"},                       # 15
        "remote_level_full",                                    # 16
        "Not Required",                                         # 17
        recent_iso,                                             # 18
        "<p>Intro paragraph</p>",                               # 19
        "<p>Role details</p>",                                  # 20
        "<p>Requirements</p>",                                  # 21
        {"name": "ZEALS", "slug": "zeals"},                     # 22
        "remote_level_partial",                                 # 23
        {"name": "Mystery Co", "slug": "mystery-co"},           # 24
    ]
    html = f'<html><head><script id="__NUXT_DATA__" type="application/json">{json.dumps(nuxt_array)}</script></head></html>'

    hits = parse_japandev_nuxt_html(html)
    assert len(hits) == 3
    # Boolean True must NOT be dereferenced into data[1]!
    assert hits[0]["sponsors_visas"] is True

    async def fake_execute(self, client, url, **kwargs):
        return SimpleNamespace(status_code=200, text=html)

    async def fake_resolve_redirects(client, jobs):
        return None

    monkeypatch.setattr(JapanDevSource, "execute_request", fake_execute)
    monkeypatch.setattr(JapanDevSource, "_resolve_redirect_links", staticmethod(fake_resolve_redirects))
    monkeypatch.setattr(
        "app.services.job_discover.aggregator_resolve.resolve_by_company_and_title",
        lambda company_name, title: (
            {"applicationUrl": "https://job-boards.greenhouse.io/zeals/jobs/999", "source": "greenhouse"}
            if company_name == "ZEALS"
            else None
        ),
    )

    jobs = asyncio.run(JapanDevSource().fetch_jobs(client=None, compiled_patterns=compile_role_patterns(["swe"])))
    assert len(jobs) == 2
    by_comp = {j.company_name: j for j in jobs}
    assert by_comp["MODE"].apply_url == "https://jobs.ashbyhq.com/tinkermode/abc-123"
    assert by_comp["MODE"].location == "Tokyo, Japan"
    assert by_comp["MODE"].remote_status == "REMOTE"
    assert "Intro paragraph" in by_comp["MODE"].description
    assert by_comp["ZEALS"].apply_url == "https://job-boards.greenhouse.io/zeals/jobs/999"
    assert by_comp["ZEALS"].location == "Shibuya, Japan"
    assert by_comp["ZEALS"].remote_status == "HYBRID"
    assert "Mystery Co" not in by_comp


def test_age_window_and_role_filters_and_seed_integrity(monkeypatch: pytest.MonkeyPatch) -> None:
    # Default US windows
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    monkeypatch.delenv("CAREEROS_MAX_POST_AGE_DAYS", raising=False)
    monkeypatch.delenv("CAREEROS_SCRAPE_HOURS", raising=False)
    assert default_max_post_age_days() == DEFAULT_MAX_POST_AGE_DAYS == 30
    assert _scrape_lookback_hours() == DEFAULT_SCRAPE_LOOKBACK_HOURS == 336

    # Japan windows
    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    assert default_max_post_age_days() == 180
    assert _scrape_lookback_hours() == JAPAN_SCRAPE_LOOKBACK_HOURS == 4320

    # Env overrides
    monkeypatch.setenv("CAREEROS_MAX_POST_AGE_DAYS", "90")
    monkeypatch.setenv("CAREEROS_SCRAPE_HOURS", "2000")
    assert default_max_post_age_days() == 90
    assert _scrape_lookback_hours() == 2000

    # 120-day-old Japan role passes when Japan default (180d) is active
    monkeypatch.delenv("CAREEROS_MAX_POST_AGE_DAYS", raising=False)
    old_date = (datetime.now(UTC) - timedelta(days=120)).isoformat()
    ok, reason = evaluate_hard_filters(
        {
            "company": "OpenAI",
            "title": "Applied AI Engineer - Tokyo",
            "location": "Tokyo, Japan",
            "applicationUrl": "https://jobs.ashbyhq.com/OpenAI/abc-123",
            "datePosted": old_date,
        },
        {"workAuth": {}, "screeningAnswers": {}},
        {},
        {},
    )
    assert ok, reason

    # Scrape ceiling allows 4320h
    assert MAX_SCRAPE_HOURS == 4320
    assert clamp_scrape_hours(4320) == 4320
    assert JobDiscoverScrapePayload(hours=4320).hours == 4320
    assert "japan-dev.com" in UNAPPLYABLE_LISTING_HOSTS
    assert "jp.indeed.com" in UNAPPLYABLE_LISTING_HOSTS

    # Expanded SWE role patterns match Japan engineering titles
    swe_patterns = compile_role_patterns(["swe"])
    for title in (
        "Applied AI Architect",
        "Robotics Software Engineer",
        "Cloud Engineer",
        "DevOps Engineer",
        "Member of Technical Staff",
        "Full-Stack Developer",
        "Database Reliability Engineer",
        "Systems Engineer",
    ):
        assert matches_title(title, swe_patterns), title

    # Seed config integrity
    seed_path = (
        Path(__file__).resolve().parents[1]
        / "app"
        / "services"
        / "job_discover"
        / "seeds"
        / "default_company_config.json"
    )
    seed = json.loads(seed_path.read_text(encoding="utf-8"))
    assert seed["greenhouse"]["ZEALS"] == "zeals"
    assert seed["ashby"]["Tailor"] == "tailor"
    assert seed["lever"]["Mujin"] == "mujininc"
    assert seed["workable"]["Rapyuta Robotics"] == "rapyuta-robotics"
    assert seed["smartrecruiters"]["Renesas Electronics"] == "RenesasElectronics"
