# Zapply

Unified TypeScript job-search, application automation, cold outreach, and career workspace refactored from CareerOS onto a clean `backend/` (NestJS + `node:sqlite`) + `frontend/` (React 19 + Vite) architecture.

## Highlights
- **Clean-Slate Onboarding**: Starts with zero pre-loaded personal data; upload a PDF/DOCX/TXT resume to auto-extract experience, education, skills, and projects.
- **SQLite WAL + Atomic Leases**: Native `node:sqlite` database at `data/zapply.db` with `application_claims` mutexes so concurrent runs never double-apply.
- **Role-Shape Scorer & 3-Tier Dedup**: Deterministic role-family/skill/seniority matching, URL/fingerprint/fuzzy job deduplication, 3-strike freshness (`ACTIVE → POSSIBLY_CLOSED → CLOSED`), and Levels.fyi pay estimates.
- **4-Gate Submission Safety (`FILLED != READY_TO_SUBMIT`)**: Cross-field consistency checks, provenance guards, visible CAPTCHA/password manual routing, `submitAttemptedAt` crash recovery, and immutable `SubmissionReceipt` records.
- **Miscellaneous Workspace (`/misc`)**: Retains every extra CareerOS/Lunova tool cleanly behind one tab — Story Corpus, Evidence-Grounded Resume Tailor, Cover Letter Studio, Referrals CRM, Target Companies & Markets Radar, Interview Prep Checklist, and System Diagnostics.

## Quick Start
```bash
# 1. Start Backend (http://localhost:3000, SQLite at data/zapply.db)
npm --prefix backend run start:dev

# 2. Start Frontend (http://localhost:5173)
npm --prefix frontend run dev
```

Or run an isolated side-by-side instance:
```bash
PORT=3001 node backend/dist/main.js
VITE_API_TARGET=http://localhost:3001 npm --prefix frontend run dev -- --port 5174 --strictPort
```
