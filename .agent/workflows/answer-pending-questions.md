# Workflow: Answer Pending ATS Questions

Use this workflow when Zapply pauses applications in `NEEDS_REVIEW` waiting for unresolved screening questions.

## 1. Identify Running Backend URL
Check `http://localhost:3000/misc/diagnostics` (default) or `http://localhost:3001/misc/diagnostics` (isolated instance).

## 2. Inspect Candidate Profile & Ground Truth
```bash
curl -s http://localhost:3000/persona/profiles
curl -s http://localhost:3000/misc/accomplishments
curl -s http://localhost:3000/pilot/questions/pending
```
Also inspect work experience and skills for the active `candidateProfileId`:
```bash
curl -s http://localhost:3000/persona/profiles/<candidateProfileId>/work-experience
curl -s http://localhost:3000/persona/profiles/<candidateProfileId>/skills
```

## 3. Draft Grounded Answers (Truthfulness Rules)
- Only answer questions directly supported by the candidate's profile, resume, work history, skills, or Story Corpus (`accomplishments`).
- **Never guess or fabricate**:
  - Work authorization / visa sponsorship
  - Minimum salary (if `minimumAnnualSalaryUsd === 0`, ask the user first!)
  - EEO demographic fields (`gender`, `raceEthnicity`, `veteranStatus`, `disabilityStatus`) — leave unset or select `"Prefer not to answer"`
  - Employee referrals or private company-specific declarations
- Ensure distinct tech subjects (`haveDistinctSubjects` rule): do not reuse a React answer for a Python question.

## 4. Submit Approved Answers
Send each confirmed answer to unblock all queued jobs waiting on that question:
```bash
curl -s -X POST http://localhost:3000/pilot/questions/answer \
  -H "Content-Type: application/json" \
  -d '{
    "questionLabel": "<EXACT_QUESTION_LABEL>",
    "answerText": "<GROUNDED_OR_USER_CONFIRMED_ANSWER>",
    "scope": "STANDING"
  }'
```
Use `"scope": "COMPANY"` with `"companyName": "<COMPANY>"` when the answer applies strictly to one employer.
