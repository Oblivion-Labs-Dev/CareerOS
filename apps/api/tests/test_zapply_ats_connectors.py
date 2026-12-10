"""Tests for the 4 ATS job connectors ported from refactor/zapply."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock

import httpx

from app.services.job_discover.aggregation import JobAggregationService
from app.services.job_discover.dedup import get_source_priority
from app.services.job_discover.discovery.company_registry import JobSourceDiscoveryService
from app.services.job_discover.sources.breezy import BreezySource
from app.services.job_discover.sources.jazzhr import JazzHRSource
from app.services.job_discover.sources.jobvite import JobviteSource
from app.services.job_discover.sources.pinpoint import PinpointSource


def _run(coro):
    return asyncio.run(coro)


def _mock_response(status_code: int, *, json_data=None, text: str = "") -> httpx.Response:
    req = httpx.Request("GET", "https://example.test")
    if json_data is not None:
        return httpx.Response(status_code, json=json_data, request=req)
    return httpx.Response(status_code, text=text, request=req)


def test_breezy_connector_parses_postings():
    src = BreezySource()
    assert src.supports("breezy")
    assert src.supports("breezyhr")

    recent_ts = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    payload = [
        {
            "id": "b1",
            "friendly_id": "swe-backend",
            "name": "Senior Backend Engineer",
            "url": "https://acme.breezy.hr/p/swe-backend",
            "published_date": recent_ts,
            "department": "Engineering",
            "salary": "$160,000 - $195,000",
            "company": {"name": "Acme Corp"},
            "location": {"city": "Seattle", "state": {"name": "WA"}, "is_remote": True},
        }
    ]
    src.execute_request = AsyncMock(return_value=_mock_response(200, json_data=payload))

    jobs = _run(
        src.fetch_jobs(
            httpx.AsyncClient(),
            "acme",
            {},
            [],
            datetime.now(UTC) - timedelta(days=7),
        )
    )
    assert len(jobs) == 1
    assert jobs[0].source == "breezy"
    assert jobs[0].apply_url == "https://acme.breezy.hr/p/swe-backend/apply"
    assert jobs[0].remote is True
    assert jobs[0].salary_min == 160000.0
    assert jobs[0].salary_max == 195000.0


def test_jazzhr_xml_and_html_fallback():
    src = JazzHRSource()
    xml_body = """<jobs><job>
      <id>j123</id>
      <title>Platform Engineer</title>
      <department>Core Infra</department>
      <city>Austin</city><state>TX</state><country>US</country>
      <url>https://acme.applytojob.com/apply/j123/Platform-Engineer</url>
      <description><![CDATA[<p>Build resilient systems.</p>]]></description>
    </job></jobs>"""
    src.execute_request = AsyncMock(return_value=_mock_response(200, text=xml_body))

    jobs = _run(
        src.fetch_jobs(
            httpx.AsyncClient(),
            "acme",
            {},
            [],
            datetime.now(UTC) - timedelta(days=7),
        )
    )
    assert len(jobs) == 1
    assert jobs[0].external_id == "j123"
    assert jobs[0].location == "Austin, TX, US"
    assert "Build resilient systems." in jobs[0].description

    # HTML fallback when XML returns 404
    html_body = """
      <a href="/apply/abc99/Staff-SWE">Staff SWE</a>
      <ul><li>San Francisco, CA</li></ul>
    """
    src.execute_request = AsyncMock(
        side_effect=[
            _mock_response(404, text="Not found"),
            _mock_response(200, text=html_body),
        ]
    )
    fallback_jobs = _run(
        src.fetch_jobs(
            httpx.AsyncClient(),
            "acme",
            {},
            [],
            datetime.now(UTC) - timedelta(days=7),
        )
    )
    assert len(fallback_jobs) == 1
    assert fallback_jobs[0].external_id == "abc99"
    assert fallback_jobs[0].apply_url == "https://acme.applytojob.com/apply/abc99/Staff-SWE"


def test_jobvite_xml_and_html_fallback():
    src = JobviteSource()
    recent_date = (datetime.now(UTC) - timedelta(days=2)).strftime("%Y-%m-%d")
    page_html = '<script>var companyEId = "qXYZ1234";</script>'
    xml_body = f"""<result><job>
      <id>jv1</id>
      <title>Distributed Systems Engineer</title>
      <category>Engineering</category>
      <location>Remote - US</location>
      <date>{recent_date}</date>
      <apply-url>https://jobs.jobvite.com/acme/job/jv1/apply</apply-url>
      <description><![CDATA[<p>Go and Kubernetes</p>]]></description>
    </job></result>"""

    src.execute_request = AsyncMock(
        side_effect=[
            _mock_response(200, text=page_html),
            _mock_response(200, text=xml_body),
        ]
    )
    jobs = _run(
        src.fetch_jobs(
            httpx.AsyncClient(),
            "acme",
            {},
            [],
            datetime.now(UTC) - timedelta(days=7),
        )
    )
    assert len(jobs) == 1
    assert jobs[0].external_id == "jv1"
    assert jobs[0].remote is True

    # HTML fallback if XML fails
    html_only = '<a href="/acme/job/jv2">Site Reliability Engineer</a><td class="jv-job-list-location">New York, NY</td>'
    src2 = JobviteSource()
    src2.execute_request = AsyncMock(
        side_effect=[
            _mock_response(200, text=html_only),
            _mock_response(404, text=""),
        ]
    )
    jobs2 = _run(
        src2.fetch_jobs(
            httpx.AsyncClient(),
            "acme",
            {},
            [],
            datetime.now(UTC) - timedelta(days=7),
        )
    )
    assert len(jobs2) == 1
    assert jobs2[0].external_id == "jv2"
    assert jobs2[0].location == "New York, NY"


def test_pinpoint_connector_and_registration():
    src = PinpointSource()
    recent_ts = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    payload = {
        "data": [
            {
                "id": "pp42",
                "title": "Applied AI Engineer",
                "url": "https://acme.pinpointhq.com/en/postings/pp42",
                "application_url": "https://acme.pinpointhq.com/en/postings/pp42/applications/new",
                "workplace_type": "remote",
                "location": {"city": "London", "province": "UK"},
                "compensation": "$180k",
                "created_at": recent_ts,
                "updated_at": recent_ts,
                "job": {"department": {"name": "AI"}},
            }
        ]
    }
    src.execute_request = AsyncMock(return_value=_mock_response(200, json_data=payload))

    jobs = _run(
        src.fetch_jobs(
            httpx.AsyncClient(),
            "acme",
            {},
            [],
            datetime.now(UTC) - timedelta(days=7),
        )
    )
    assert len(jobs) == 1
    assert jobs[0].source == "pinpoint"
    assert jobs[0].department == "AI"
    assert jobs[0].remote is True

    # Registration & quality tier & registry URL detection
    agg = JobAggregationService()
    assert agg.get_source_adapter("breezy") is not None
    assert agg.get_source_adapter("breezyhr") is not None
    assert agg.get_source_adapter("jazzhr") is not None
    assert agg.get_source_adapter("jobvite") is not None
    assert agg.get_source_adapter("pinpoint") is not None

    for name in ("breezy", "jazzhr", "jobvite", "pinpoint"):
        assert get_source_priority({"source": name}) == 95

    assert JobSourceDiscoveryService.fingerprint_ats("https://acme.breezy.hr")["provider"] == "breezyhr"
    assert JobSourceDiscoveryService.fingerprint_ats("https://acme.applytojob.com/apply")["provider"] == "jazzhr"
    assert JobSourceDiscoveryService.fingerprint_ats("https://app.jazz.co/feeds/export/jobs/acme")["provider"] == "jazzhr"
    assert JobSourceDiscoveryService.fingerprint_ats("https://jobs.jobvite.com/acme/jobs")["provider"] == "jobvite"
    assert JobSourceDiscoveryService.fingerprint_ats("https://acme.pinpointhq.com/postings.json")["provider"] == "pinpoint"
