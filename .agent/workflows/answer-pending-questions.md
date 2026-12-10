# Workflow: Answer Pending ATS Questions

Use this workflow when CareerOS pauses applications in `NEEDS_REVIEW` or `MANUAL_REVIEW` waiting for unresolved screening questions.

## 1. Check Running API & Diagnostics
- CareerOS API runs on `http://localhost:4000` (check `GET http://localhost:4000/diagnostic/health` and `GET http://localhost:4000/diagnostic/agent-providers`).

## 2. Inspect Candidate Profile & Ground Truth
```powershell
curl -s http://localhost:4000/profile
curl -s http://localhost:4000/application-assistant/autopilot/pending-questions
```
Inspect `workExperience`, `education`, `skills`, `storyCorpus`, and `customFields` in the returned profile before proposing any answer.

## 3. Enforce CareerOS Truthfulness & Safety Rules
- Only answer questions directly supported by the candidate's profile, resume, work history, skills, or approved Story Corpus.
- **Never guess, infer, or fabricate**:
  - Work authorization, U.S. citizenship, export-control / ITAR status, or visa sponsorship
  - Compensation / minimum salary (if unset, ask the user first)
  - EEO demographic fields (`gender`, `raceEthnicity`, `veteran`, `disability`) — leave unset or select `"Prefer not to answer"`
  - Employee referrals, clearance IDs, or private employer-specific declarations
- Preserve distinct tech subjects: never reuse an answer for one technology (e.g. React) to answer a question about another (e.g. Python).

## 4. Submit Approved Answers
Send confirmed answers through the CareerOS Answer Bank / Autopilot pending-question endpoints so all blocked jobs waiting on that question can resume cleanly:
- Open `/intelligence/answers` or `/applications` Review tab in the UI, or post via the documented API router under `apps/api/app/routers/application_assistant/answers.py` / `autopilot.py`.
