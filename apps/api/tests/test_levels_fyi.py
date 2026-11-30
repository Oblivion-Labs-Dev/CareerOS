import json

import httpx

from app.services.levels_fyi import LevelsFyiClient, job_family_for, location_query, pick_level, seniority_for

LEVELS = [
    {"level": "L4", "secondaryLevelName": "SWE III", "medianTotalCompensation": 285000,
     "p10TotalCompensation": 250000, "p90TotalCompensation": 337250},
    {"level": "L5", "secondaryLevelName": "Senior SWE", "medianTotalCompensation": 450000,
     "p10TotalCompensation": 324000, "p90TotalCompensation": 512000},
    {"level": "L7", "secondaryLevelName": "Senior Staff SWE", "medianTotalCompensation": 796250,
     "p10TotalCompensation": 676000, "p90TotalCompensation": 900000},
]


def fake_server(calls, *, salaries=None, status=200):
    def handler(request: httpx.Request) -> httpx.Response:
        params = json.loads(request.content)["params"]
        calls.append(params)
        if status != 200:
            return httpx.Response(status)
        name = params["name"]
        if name == "search-companies":
            body = [{"name": "Google", "slug": "google"}]
        elif name == "search-locations":
            body = [{"displayValue": "Seattle", "slug": "seattle-usa", "type": "city",
                     "parent": {"displayValue": "Greater Seattle Area, US", "slug": "greater-seattle-area"}}]
        else:
            body = salaries if salaries is not None else {"companies": [{"companySlug": "google", "levels": LEVELS}]}
        message = {"jsonrpc": "2.0", "id": 1, "result": {"content": [{"type": "text", "text": json.dumps(body)}]}}
        return httpx.Response(200, text=f"event: message\ndata: {json.dumps(message)}\n\n")
    return httpx.MockTransport(handler)


def test_senior_title_maps_to_senior_level_in_metro_and_is_cached():
    calls = []
    client = LevelsFyiClient(transport=fake_server(calls))
    result = client.pay_for_job("Google", "Senior Software Engineer", "Seattle, WA; Remote")
    assert result["status"] == "ok"
    assert (result["level"], result["median"], result["p10"], result["p90"]) == ("L5", 450000, 324000, 512000)
    assert result["location"] == "Greater Seattle Area, US"
    assert calls[-1]["arguments"] == {"jobFamilySlug": "software-engineer",
                                      "locationSlug": "greater-seattle-area", "companySlugs": ["google"]}
    client.pay_for_job("google", "senior software engineer", "seattle, wa; remote")
    assert len(calls) == 3  # second lookup served from cache


def test_unknown_seniority_reports_range_not_a_guessed_level():
    result = LevelsFyiClient(transport=fake_server([])).pay_for_job("Google", "Software Engineer", "Remote")
    assert result["level"] is None and result["median"] is None
    assert (result["p10"], result["p90"]) == (250000, 900000)


def test_no_levels_is_no_data_and_rate_limit_is_error_not_cached():
    assert LevelsFyiClient(transport=fake_server([], salaries={"companies": []})).pay_for_job(
        "Google", "Software Engineer", "Seattle")["status"] == "no_data"
    calls = []
    client = LevelsFyiClient(transport=fake_server(calls, status=429))
    first = client.pay_for_job("Google", "Software Engineer", "Seattle")
    assert first["status"] == "error" and "rate limit" in first["reason"]
    client.pay_for_job("Google", "Software Engineer", "Seattle")
    assert len(calls) == 2  # errors are retried, not cached


def test_unsupported_role_makes_no_network_call():
    calls = []
    result = LevelsFyiClient(transport=fake_server(calls)).pay_for_job("Google", "Office Coordinator", "Seattle")
    assert result["status"] == "no_data" and calls == []


def test_helpers():
    assert job_family_for("Sr. Engineering Manager") == "software-engineering-manager"
    assert seniority_for("Sr. Backend Developer") == "senior"
    assert seniority_for("Senior Staff Engineer") == "staff"
    assert pick_level(LEVELS, "staff")["level"] == "L7"
    assert pick_level(LEVELS, "principal") is None
    assert location_query("Remote / Austin, TX") == "Austin"
    assert location_query("Remote") is None
