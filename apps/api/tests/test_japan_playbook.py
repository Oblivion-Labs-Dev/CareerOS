"""Tests for the Japan Top-1% SWE Research Playbook service and API endpoint."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.db.store import session_scope, set_kv
from app.main import app
from app.services.application_assistant.persistence import save_autopilot_job
from app.services.japan_playbook import build_japan_playbook_response


def test_japan_playbook_profile_fit_pii_safe_and_live_counts() -> None:
    with session_scope() as db:
        set_kv(
            db,
            "profile",
            {
                "currentTitle": "Senior Software Engineer",
                "yearsExperience": "9",
                "email": "secret-email@example.com",
                "phone": "555-0199",
                "education": [
                    {
                        "school": "Santa Clara University",
                        "degree": "Master's Degree",
                        "discipline": "Computer Science",
                    },
                    {
                        "school": "PICT",
                        "degree": "Bachelor's Degree",
                        "discipline": "Computer Science",
                    },
                ],
                "workExperience": [
                    {"company": "Microsoft", "title": "Senior Software Engineer"},
                    {"company": "Amazon", "title": "SDE II"},
                ],
            },
        )
        save_autopilot_job(
            db,
            {
                "id": "apjob_jp_test_1",
                "company": "OpenAI",
                "title": "Applied AI Engineer - Tokyo",
                "location": "Tokyo, Japan",
                "applicationUrl": "https://jobs.ashbyhq.com/OpenAI/abc-1",
                "status": "QUEUED",
                "matchScore": 48.0,
                "queuePriority": 5000.0,
            },
        )
        save_autopilot_job(
            db,
            {
                "id": "apjob_jp_test_2",
                "company": "PayPay",
                "title": "Senior Backend Engineer",
                "location": "Tokyo, Japan",
                "applicationUrl": "https://job-boards.greenhouse.io/paypay/jobs/12345",
                "status": "QUEUED",
                "matchScore": 65.0,
                "queuePriority": 4000.0,
            },
        )
        save_autopilot_job(
            db,
            {
                "id": "apjob_us_test_1",
                "company": "Stripe",
                "title": "Backend Engineer",
                "location": "San Francisco, CA",
                "applicationUrl": "https://stripe.com/jobs/search?gh_jid=999",
                "status": "QUEUED",
                "matchScore": 80.0,
            },
        )

        payload = build_japan_playbook_response(db)

    assert payload["success"] is True
    fit = payload["profileFit"]
    assert fit["hasMasters"] is True
    assert fit["hasBachelors"] is True
    assert fit["yearsExperience"] == 9
    assert fit["educationPoints"] == 20
    assert fit["experiencePoints"] == 15
    assert fit["baseHspPointsWithoutAgeOrSalary"] == 35
    assert fit["jSkipEligibleAt20m"] is True
    assert fit["notableCompanies"] == ["Microsoft", "Amazon"]
    assert "J-Skip" in fit["suggestedResumeHeader"]

    # Ensure no PII from profile leaks into serialized payload
    serialized = json.dumps(payload)
    assert "secret-email@example.com" not in serialized
    assert "555-0199" not in serialized

    live = payload["livePipeline"]
    assert live["submittableQueued"] >= 2
    assert live["tier1Queued"] >= 1
    assert live["tier2Queued"] >= 1
    top_companies = {j["company"] for j in live["topQueuedJobs"]}
    assert "OpenAI" in top_companies
    assert "PayPay" in top_companies
    assert "Stripe" not in top_companies


def test_japan_playbook_empty_profile_graceful_and_http_endpoint() -> None:
    with session_scope() as db:
        set_kv(db, "profile", {})
        payload = build_japan_playbook_response(db)
        assert payload["profileFit"]["yearsExperience"] == 0
        assert payload["profileFit"]["jSkipEligibleAt20m"] is False

    client = TestClient(app)
    resp = client.get("/japan/playbook")
    assert resp.status_code == 200
    body = resp.json()
    for key in (
        "marketBenchmarks",
        "companyTiers",
        "visaPathways",
        "hspPointsTable",
        "callbackPlaybook",
        "offerTraps",
        "profileFit",
        "livePipeline",
        "sources",
    ):
        assert key in body
