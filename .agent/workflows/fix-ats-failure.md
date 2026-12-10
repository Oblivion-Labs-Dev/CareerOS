# Workflow: Diagnose & Fix ATS Form Automation Failures

Use this workflow when Playwright autopilot runs fail, stall, or land in `NEEDS_REVIEW` / `MANUAL_REVIEW` / `UNVERIFIED`.

## 1. Collect Diagnostics Snapshot
```powershell
curl -s http://localhost:4000/diagnostic/health
curl -s http://localhost:4000/diagnostic/agent-providers
curl -s http://localhost:4000/diagnostic/errors
```
Check:
- `GET /diagnostic/runs` and `GET /diagnostic/outcomes` for failure reasons and step timelines
- `apps/api/data/application_assistant/screenshots/` and `tailored_resumes/` for visual evidence
- `agentProviders` for local Ollama / `claude` / `agy` / `codex` CLI availability

## 2. Respect CareerOS Safety Invariants Before Retrying
- **CRITICAL**: Never automatically requeue an `UNVERIFIED` / `SUBMISSION_UNKNOWN` application unless email confirmation or the user explicitly confirms no submission occurred.
- Never bypass a CAPTCHA, login/password wall, or anti-bot gate — route those to human Assisted Fill (`MANUAL_REVIEW`).
- Never trigger real/live application submissions from tests or ad-hoc scripts (`CAREEROS_LIVE_APPLY=1` + `CAREEROS_APPROVED_JOB_IDS` gating applies).

## 3. Patch & Verify
- Field filling, selectors, and browser execution live in `apps/api/app/services/application_assistant/` (`playwright_autopilot_executor.py`, `autopilot_runner.py`, `cross_field_validator.py`, `submission_policy.py`).
- After fixing selectors, mappings, or guards:
```powershell
python -m pytest apps/api/tests/test_autopilot_run_handoff.py apps/api/tests/test_autopilot_tailoring_mode.py apps/api/tests/test_healing_response.py -q
```
- Add a focused regression test in `apps/api/tests/` that fails before the fix and passes after it.
