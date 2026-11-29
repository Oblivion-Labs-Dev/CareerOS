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

    jobs = asyncio.run(
        JapanDevSource().fetch_jobs(
            client=None,
            config={"crawlSitemap": False},
            compiled_patterns=compile_role_patterns(["swe"]),
        )
    )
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
    assert "ranked.jp" in UNAPPLYABLE_LISTING_HOSTS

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
    assert seed["greenhouse"]["PayPay"] == "paypay"
    assert seed["greenhouse"]["PayPay Card"] == "paypaycard"
    assert seed["greenhouse"]["PayPay Securities"] == "paypaysec"
    assert seed["greenhouse"]["Tenstorrent"] == "tenstorrent"
    assert seed["greenhouse"]["Scopely"] == "scopely"
    assert seed["greenhouse"]["Startale"] == "startale"
    assert seed["ashby"]["Tailor"] == "tailor"
    assert seed["ashby"]["Beyondsoft"] == "beyondsoft"
    assert seed["ashby"]["Airwallex"] == "airwallex"
    assert seed["lever"]["Mujin"] == "mujininc"
    assert seed["lever"]["ispace"] == "ispace-inc"
    assert seed["workable"]["Rapyuta Robotics"] == "rapyuta-robotics"
    assert seed["smartrecruiters"]["Renesas Electronics"] == "RenesasElectronics"


def test_default_min_match_score_and_japan_locations(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services.application_assistant.autopilot_runner import default_min_match_score
    from app.services.job_discover.location_filter import is_japan_location
    from app.services.job_discover.scraper_service import _normalize_japan_board_location

    monkeypatch.delenv("AUTOPILOT_MIN_MATCH_SCORE", raising=False)
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    assert default_min_match_score() == 60.0
    assert _normalize_japan_board_location("Remote", "paypay") == "Remote"

    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    assert default_min_match_score() == 0.0
    assert _normalize_japan_board_location("Remote", "paypay") == "Remote, Japan"
    assert _normalize_japan_board_location("Hybrid", "paypaycard") == "Hybrid, Japan"
    assert _normalize_japan_board_location("", "zeals") == "Japan"
    assert _normalize_japan_board_location("Remote", "stripe") == "Remote"
    assert _normalize_japan_board_location("San Francisco, CA", "paypay") == "San Francisco, CA"

    monkeypatch.setenv("AUTOPILOT_MIN_MATCH_SCORE", "42")
    assert default_min_match_score() == 42.0

    for loc in ("北海道札幌市", "愛知県", "東京都港区", "Aichi, Japan", "Hokkaido", "Tsukuba"):
        assert is_japan_location(loc), loc


def test_japandev_detail_sitemap_and_rankedjp_parsing(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services.job_discover.sources.japandev import parse_japandev_detail_nuxt_html
    from app.services.job_discover.sources.rankedjp import (
        RankedJpSource,
        _select_rankedjp_urls,
        parse_rankedjp_job_html,
    )

    recent_iso = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    detail_nuxt = [
        {"job": 1},
        {
            "id": 505,
            "title": 2,
            "slug": 3,
            "location": 4,
            "application_url": 5,
            "company": 6,
            "remote_level": 7,
            "sponsors_visas": True,
            "updated_at": 8,
        },
        "Senior Backend Engineer",
        "paypay-sr-backend",
        "Tokyo",
        "https://job-boards.greenhouse.io/paypay/jobs/4089251004",
        {"name": "PayPay", "slug": "paypay"},
        "remote_level_partial",
        recent_iso,
    ]
    detail_html = f'<script id="__NUXT_DATA__" type="application/json">{json.dumps(detail_nuxt)}</script>'
    parsed_detail = parse_japandev_detail_nuxt_html(detail_html)
    assert parsed_detail is not None
    assert parsed_detail["application_url"] == "https://job-boards.greenhouse.io/paypay/jobs/4089251004"
    assert parsed_detail["sponsors_visas"] is True

    # Test JapanDevSource merging /jobs (1 hit) + sitemap.xml (1 duplicate + 1 new detail)
    list_nuxt = [
        {"algoliaState": 1},
        {"nbHits": 1, "hits": 2},
        [3],
        {"id": 101, "title": 4, "slug": 5, "location": 6,
         "application_url": 7, "company": 8, "remote_level": 9, "updated_at": 10},
        "AI Platform Engineer",
        "existing-role-slug",
        "Tokyo",
        "https://jobs.ashbyhq.com/tailor/111",
        {"name": "Tailor", "slug": "tailor"},
        "remote_level_full",
        recent_iso,
    ]
    list_html = f'<script id="__NUXT_DATA__" type="application/json">{json.dumps(list_nuxt)}</script>'
    sitemap_xml = (
        "<urlset>"
        "<url><loc>https://japan-dev.com/jobs/tailor/existing-role-slug</loc></url>"
        "<url><loc>https://japan-dev.com/jobs/paypay/paypay-sr-backend</loc></url>"
        "</urlset>"
    )

    async def fake_jdev_execute(self, client, url, **kwargs):
        if "sitemap.xml" in url:
            return SimpleNamespace(status_code=200, text=sitemap_xml)
        if "paypay-sr-backend" in url:
            return SimpleNamespace(status_code=200, text=detail_html)
        return SimpleNamespace(status_code=200, text=list_html)

    async def fake_resolve_none(client, jobs):
        return None

    async def fake_ats_none(jobs):
        return None

    monkeypatch.setattr(JapanDevSource, "execute_request", fake_jdev_execute)
    monkeypatch.setattr(JapanDevSource, "_resolve_redirect_links", staticmethod(fake_resolve_none))
    monkeypatch.setattr(JapanDevSource, "_resolve_missing_ats_urls", staticmethod(fake_ats_none))
    jdev_jobs = asyncio.run(JapanDevSource().fetch_jobs(client=None, compiled_patterns=compile_role_patterns(["swe"])))
    assert len(jdev_jobs) == 2
    assert {j.company_name for j in jdev_jobs} == {"Tailor", "PayPay"}

    # Ranked.jp primary anchor vs sidebar exclusion
    ranked_html = """
    <html><head>
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"JobPosting","title":"Backend Engineer (Python)","datePosted":"2026-11-28",
     "hiringOrganization":{"@type":"Organization","name":"Startale"},
     "jobLocation":{"@type":"Place","address":{"addressLocality":"Tokyo","addressCountry":"JP"}},
     "description":"<p>Build web3 infra</p>"}
    </script></head><body>
    <a class="hosted-job-apply hosted-job-apply--head" href="https://job-boards.greenhouse.io/startale/jobs/12345">View original posting</a>
    <aside><a href="https://jobs.ashbyhq.com/unrelated-sidebar/999">Featured</a></aside>
    </body></html>
    """
    parsed_ranked = parse_rankedjp_job_html(ranked_html, "https://ranked.jp/en/japan/tokyo/software-and-it-jobs/backend-python-1/")
    assert parsed_ranked is not None
    assert parsed_ranked["apply_url"] == "https://job-boards.greenhouse.io/startale/jobs/12345"
    assert "unrelated-sidebar" not in parsed_ranked["apply_url"]

    ranked_sidebar_only_html = """
    <html><head>
    <script type="application/ld+json">
    {"@type":"JobPosting","title":"Software Engineer","hiringOrganization":{"name":"Amazon"}}
    </script></head><body>
    <aside><a href="https://jobs.ashbyhq.com/openai/999">Featured</a></aside>
    </body></html>
    """
    parsed_no_btn = parse_rankedjp_job_html(ranked_sidebar_only_html, "https://ranked.jp/en/japan/tokyo/software-and-it-jobs/amz-1/")
    assert parsed_no_btn is not None
    assert parsed_no_btn["apply_url"] == ""

    selected = _select_rankedjp_urls(
        "<urlset>"
        "<url><loc>https://ranked.jp/en/japan/tokyo/business-and-corporate-jobs/sales-1/</loc></url>"
        "<url><loc>https://ranked.jp/en/japan/tokyo/software-and-it-jobs/it-helpdesk-1/</loc></url>"
        "<url><loc>https://ranked.jp/en/japan/tokyo/software-and-it-jobs/senior-ai-engineer-2/</loc></url>"
        "</urlset>",
        max_pages=2,
    )
    assert len(selected) == 2
    assert selected[0].endswith("senior-ai-engineer-2/")
    assert not any("business-and-corporate-jobs" in u for u in selected)

    # Full RankedJpSource.fetch_jobs flow drops unresolvable jobs
    ranked_sm = (
        "<urlset>"
        "<url><loc>https://ranked.jp/en/japan/tokyo/software-and-it-jobs/backend-python-1/</loc></url>"
        "<url><loc>https://ranked.jp/en/japan/tokyo/software-and-it-jobs/amz-1/</loc></url>"
        "</urlset>"
    )

    async def fake_ranked_execute(self, client, url, **kwargs):
        if "sitemap" in url:
            return SimpleNamespace(status_code=200, text=ranked_sm)
        if "amz-1" in url:
            return SimpleNamespace(status_code=200, text=ranked_sidebar_only_html)
        return SimpleNamespace(status_code=200, text=ranked_html)

    monkeypatch.setattr(RankedJpSource, "execute_request", fake_ranked_execute)
    monkeypatch.setattr(RankedJpSource, "_resolve_redirect_links", staticmethod(fake_resolve_none))
    monkeypatch.setattr(RankedJpSource, "_resolve_missing_ats_urls", staticmethod(fake_ats_none))
    r_jobs = asyncio.run(RankedJpSource().fetch_jobs(client=None, compiled_patterns=compile_role_patterns(["swe"])))
    assert len(r_jobs) == 1
    assert r_jobs[0].company_name == "Startale"
    assert r_jobs[0].location == "Tokyo, JP, Japan"


def test_himalayas_and_jobicy_japan_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services.job_discover.sources.himalayas import HimalayasSource
    from app.services.job_discover.sources.jobicy import JobicySource

    him_calls: list[tuple[str, dict]] = []
    recent_iso = (datetime.now(UTC) - timedelta(days=1)).isoformat()

    async def fake_him_execute(self, client, url, params=None, **kwargs):
        him_calls.append((url, dict(params or {})))
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "jobs": [
                    {
                        "guid": "h-jp-1",
                        "title": "Backend Engineer",
                        "companyName": "Bjak",
                        "applicationLink": "https://jobs.lever.co/bjak/123",
                        "pubDate": recent_iso,
                        "locationRestrictions": ["Japan"],
                    }
                ]
                if (params or {}).get("q") == "backend engineer" and (params or {}).get("offset", 0) == 0
                else []
            },
        )

    monkeypatch.setattr(HimalayasSource, "execute_request", fake_him_execute)
    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    h_jobs = asyncio.run(
        HimalayasSource().fetch_jobs(
            client=None, company="all", config={}, compiled_patterns=compile_role_patterns(["swe"]), cutoff=datetime.now(UTC) - timedelta(days=30)
        )
    )
    assert len(h_jobs) == 1
    assert h_jobs[0].company_name == "Bjak"
    assert any(url == HimalayasSource.SEARCH_API_BASE and params.get("country") == "Japan" for url, params in him_calls)

    # US mode still hits API_BASE
    him_calls.clear()
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    asyncio.run(
        HimalayasSource().fetch_jobs(
            client=None, company="all", config={}, compiled_patterns=compile_role_patterns(["swe"]), cutoff=datetime.now(UTC) - timedelta(days=30)
        )
    )
    assert him_calls[0][0] == HimalayasSource.API_BASE

    jobicy_urls: list[str] = []

    async def fake_jobicy_execute(self, client, url, **kwargs):
        jobicy_urls.append(url)
        return SimpleNamespace(status_code=200, json=lambda: {"jobs": []})

    monkeypatch.setattr(JobicySource, "execute_request", fake_jobicy_execute)
    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    asyncio.run(JobicySource().fetch_jobs(client=None))
    assert "geo=japan" in jobicy_urls[-1]
    assert "industry=" not in jobicy_urls[-1]

    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    asyncio.run(JobicySource().fetch_jobs(client=None))
    assert "geo=usa" in jobicy_urls[-1]
    assert "industry=engineering" in jobicy_urls[-1]
