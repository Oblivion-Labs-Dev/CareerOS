# Workflow: Diagnose & Fix ATS Form Automation Failures

Use this workflow when Playwright runs fail, stall, or land in `NEEDS_REVIEW` / `SUBMISSION_UNKNOWN`.

## 1. Collect Diagnostics Snapshot
```bash
curl -s http://localhost:3000/misc/diagnostics
curl -s http://localhost:3000/ledger/entries
```
Check:
- `recentPilotRuns` for `status`, `fieldsFilled`, and `errorMessage`
- `activeLeases` for expired or orphaned `application_claims`
- `deferredJobs` and `vigilQueueSummary`
- `agentProviders` to verify local Ollama / CLI availability

## 2. Respect Safety Rules Before Retrying
- **CRITICAL**: Never automatically requeue a `SUBMISSION_UNKNOWN` entry unless email confirmation (`LedgerController` email sync) or the user explicitly confirms no submission occurred.
- Check `GET /ledger/entries/<id>/receipt` to inspect exactly what fields, provenance, policy decision, and screenshot were captured before failure.
- If a CAPTCHA or login wall blocked the run, leave it for manual Assisted Fill (`POST /pilot/runs/assisted-fill`) rather than trying to bypass it.
- Release a stuck lease (`DELETE /misc/diagnostics/leases/<urlEncodedClaimKey>`) only after confirming no Playwright run holds that `ownerRunId`.

## 3. Patch & Verify
- Field filling & ATS selectors live under `backend/src/pilot/`.
- Safety gates live in `backend/src/pilot/safety/` (`submission-policy.util.ts`, `cross-field-validator.util.ts`).
- After fixing selectors, timeouts, or answer mappings:
  ```bash
  npm --prefix backend run typecheck
  npm --prefix backend run build
  npm --prefix backend run test
  ```
- Add or update unit tests in `backend/test/` covering the regression before finishing.
