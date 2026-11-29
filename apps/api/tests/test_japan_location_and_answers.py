"""Regression tests for Japan-only target mode (location filter, ranker, and answer resolver)."""

from __future__ import annotations

import pytest

from app.services.application_assistant.job_filter_ranker import (
    evaluate_hard_filters,
    job_matches_japan,
    queue_priority_score,
)
from app.services.application_assistant.profile_answer_resolver import resolve_answer
from app.services.job_discover.location_filter import (
    get_target_country,
    is_japan_location,
    is_target_location,
    is_us_location,
)
from app.services.job_discover.scraper_service import _as_job_dicts


def _sample_profile() -> dict:
    return {
        "firstName": "Akshay",
        "lastName": "Borse",
        "email": "test@example.com",
        "phone": "555-0100",
        "location": "Seattle, WA",
        "city": "Seattle",
        "state": "Washington",
        "country": "United States",
        "citizenshipCountry": "India",
        "salaryExpectations": "$150,000",
        "workAuth": {
            "authorizedToWorkInUS": True,
            "authorizationType": "H-1B",
            "requiresSponsorshipNowOrFuture": True,
            "permanentWorkAuthorization": False,
            "usCitizen": False,
            "usNational": False,
        },
        "screeningAnswers": {
            "auth_us": {
                "question": "Are you legally authorized to work in the United States?",
                "answer": "Yes",
            },
            "salary_usd": {
                "question": "What is your expected annual salary?",
                "answer": "$150,000",
            },
        },
    }


def test_is_japan_location():
    assert is_japan_location("Tokyo, Japan") is True
    assert is_japan_location("Remote - Japan") is True
    assert is_japan_location("Osaka, JP") is True
    assert is_japan_location("東京都渋谷区") is True
    assert is_japan_location("San Francisco | Tokyo") is True
    assert is_japan_location("Seattle, WA") is False
    assert is_japan_location("Remote") is False
    assert is_japan_location("") is False


def test_is_target_location_switches_by_env(monkeypatch):
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    assert get_target_country() == "us"
    assert is_target_location("Seattle, WA") is True
    assert is_target_location("Tokyo, Japan") is False

    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    assert get_target_country() == "japan"
    assert is_target_location("Tokyo, Japan") is True
    assert is_target_location("Seattle, WA") is False
    assert is_target_location("Remote") is False
    assert is_us_location("Seattle, WA") is True


def test_as_job_dicts_accepts_multi_office_japan_listing(monkeypatch):
    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    rows = _as_job_dicts([
        {"title": "Backend Engineer", "location": "San Francisco, CA", "locations": ["Tokyo, Japan"]},
        {"title": "Backend Engineer", "location": "Seattle, WA"},
    ])
    assert len(rows) == 1
    assert rows[0]["locations"] == ["Tokyo, Japan"]


def test_hard_filters_and_ranking_in_japan_mode(monkeypatch):
    monkeypatch.setenv("CAREEROS_TARGET_COUNTRY", "japan")
    profile = _sample_profile()

    jp_job = {
        "id": "job_jp",
        "company": "OpenAI",
        "title": "Applied AI Engineer - Tokyo",
        "location": "Tokyo, Japan",
        "applicationUrl": "https://jobs.ashbyhq.com/openai/1234",
        "matchScore": 80,
        "postingDate": "2026-11-28T00:00:00Z",
    }
    us_job = {
        "id": "job_us",
        "company": "Stripe",
        "title": "Senior Software Engineer",
        "location": "Seattle, WA",
        "applicationUrl": "https://boards.greenhouse.io/stripe/jobs/999",
        "matchScore": 95,
        "postingDate": "2026-11-28T00:00:00Z",
    }

    ok_jp, reason_jp = evaluate_hard_filters(jp_job, profile, {})
    assert ok_jp is True, reason_jp
    assert job_matches_japan(jp_job) is True

    ok_us, reason_us = evaluate_hard_filters(us_job, profile, {})
    assert ok_us is False
    assert "Japan" in reason_us

    assert queue_priority_score(jp_job) > queue_priority_score(us_job)


def test_hard_filters_default_us_mode_unchanged(monkeypatch):
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    profile = _sample_profile()
    us_job = {
        "id": "job_us",
        "company": "Stripe",
        "title": "Senior Software Engineer",
        "location": "Seattle, WA",
        "applicationUrl": "https://boards.greenhouse.io/stripe/jobs/999",
    }
    jp_job = {
        "id": "job_jp",
        "company": "OpenAI",
        "title": "Applied AI Engineer",
        "location": "Tokyo, Japan",
        "applicationUrl": "https://jobs.ashbyhq.com/openai/1234",
    }
    assert evaluate_hard_filters(us_job, profile, {})[0] is True
    assert evaluate_hard_filters(jp_job, profile, {})[0] is False


def test_japan_answer_resolver_guards(monkeypatch):
    monkeypatch.delenv("CAREEROS_TARGET_COUNTRY", raising=False)
    profile = _sample_profile()
    jp_loc = "Tokyo, Japan"

    # Generic work authorization & sponsorship on a Japan job
    assert resolve_answer(
        "Are you legally authorized to work?",
        profile,
        options=["Yes", "No"],
        job_location=jp_loc,
    ).answer == "No"

    assert resolve_answer(
        "Will you now or in the future require visa sponsorship?",
        profile,
        options=["Yes", "No"],
        job_location=jp_loc,
    ).answer == "Yes"

    # Free-text visa type must NOT leak H-1B on a Japan job
    visa_res = resolve_answer(
        "What type of visa sponsorship do you require?",
        profile,
        job_location=jp_loc,
    )
    assert visa_res.answer is None

    # Salary & currency must NOT leak USD / $150k on a Japan job
    assert resolve_answer(
        "What is your expected annual salary?",
        profile,
        job_location=jp_loc,
    ).answer is None
    assert resolve_answer(
        "What currency should we use for your desired salary?",
        profile,
        options=["USD", "JPY"],
        job_location=jp_loc,
    ).answer is None

    # Japanese language / JLPT must stay unanswered for review
    assert resolve_answer(
        "What is your Japanese proficiency (JLPT level)?",
        profile,
        options=["Native", "Business (N1/N2)", "Conversational", "None"],
        job_location=jp_loc,
    ).answer is None

    # Current residence in Tokyo -> No
    assert resolve_answer(
        "Are you currently located in Tokyo?",
        profile,
        options=["Yes", "No"],
        job_location=jp_loc,
    ).answer == "No"

    # US job with US profile remains unchanged
    us_loc = "Seattle, WA"
    assert resolve_answer(
        "Are you legally authorized to work in the United States?",
        profile,
        options=["Yes", "No"],
        job_location=us_loc,
    ).answer == "Yes"
    assert resolve_answer(
        "What type of visa sponsorship do you require?",
        profile,
        job_location=us_loc,
    ).answer == "H-1B"
