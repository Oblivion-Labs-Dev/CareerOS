# Zapply — Universal Agent & Developer Guide

This repository runs best when paired with an AI coding agent (**Claude Code**, **Antigravity / AGY**, **Codex**, **Cursor**) and/or local **Ollama** (`http://localhost:11434`). When running inside an agent workspace, you can use local models to answer pending ATS screening questions, inspect Diagnostics, and fix form automation issues directly.

---

## 1. Repository Layout

```text
zapply/
├── backend/              # NestJS 10 + native node:sqlite WAL + Playwright
│   ├── src/
│   │   ├── database/     # SQLite WAL engine, schema, atomic application_claims leases
│   │   ├── settings/     # UI-configurable LLM, Gmail IMAP/SMTP & Explorium settings
│   │   ├── persona/      # Candidate profiles, PDF/DOCX resume parser, multi-resume store
│   │   ├── scout/        # 13 ATS connectors, 3-tier dedup, 3-strike freshness, Levels.fyi pay
│   │   ├── compass/      # Role-Shape Scorer & user-configured seniority/exclusion filters
│   │   ├── recall/       # Evidence-grounded AnswerResolver & Recall vault
│   │   ├── pilot/        # 4-gate SubmissionPolicy, CrossFieldValidator, Playwright form engine
│   │   ├── ledger/       # Application lifecycle tracker, crash recovery, SubmissionReceipts
│   │   ├── outreach/     # Candidate-grounded cold outreach drafting & discovery
│   │   └── misc/         # Story Corpus, Resume Tailor, Cover Letters, Referrals, Markets, Prep, Diagnostics
│   └── test/             # Vitest test suite (run via npm --prefix backend run test)
├── frontend/             # Vite + React 19 + Botanical Jade 2.5D UI
├── docs/                 # Architecture notes
└── .agent/workflows/     # Reusable step-by-step agent playbooks
```

---

## 2. Running & Verifying

### Default Ports
```bash
npm --prefix backend run start:dev     # http://localhost:3000 (SQLite at data/zapply.db)
npm --prefix frontend run dev          # http://localhost:5173 (proxies /api -> localhost:3000)
```

### Side-by-Side Isolated Instance
```bash
ZAPPLY_DB_PATH=./data/zapply.db PORT=3001 node backend/dist/main.js
VITE_API_TARGET=http://localhost:3001 npm --prefix frontend run dev -- --port 5174 --strictPort
```

### Build, Typecheck, Lint & Tests
```bash
npm --prefix backend run typecheck
npm --prefix backend run build
npm --prefix backend run test
npm --prefix frontend run lint
npm --prefix frontend run build
```

---

## 3. How Local Models & CLI Agents Are Used

`OracleService` (`backend/src/oracle/services/oracle.service.ts`) automatically detects:
1. **Local Ollama** (`http://localhost:11434`, default model `qwen3:8b`, configurable in `/settings`).
2. **Installed CLI Agents** (`claude`, `agy`, `codex`) on `PATH`.
3. **Optional Cloud API Keys** (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`) configured via UI `/settings`.

Diagnostics exposes live detection status at `GET /misc/diagnostics` (`agentProviders`).

---

## 4. Live API Endpoints for Agent Workflows

Replace `http://localhost:3000` with `http://localhost:3001` if running isolated:

- **Candidate Context**:
  - `GET /persona/profiles`
  - `GET /persona/profiles/:id/work-experience`
  - `GET /persona/profiles/:id/skills`
  - `GET /misc/accomplishments`
- **Answer Pending ATS Questions (Answer-Once-Unblock-Many)**:
  - `GET /pilot/questions/pending`
  - `POST /pilot/questions/answer` (`{ questionLabel, answerText, scope, companyName? }`)
  - `GET /recall/answers` / `POST /recall/answers`
- **Triage Failures & Diagnostics**:
  - `GET /misc/diagnostics` (DB WAL status, counts, active atomic leases, Vigil queue, recent Pilot runs, detected local CLIs/Ollama)
  - `DELETE /misc/diagnostics/leases/:claimKey` (release a stuck lease only after verifying the browser run is dead)
  - `GET /ledger/entries` & `GET /ledger/entries/:id/receipt`
  - `POST /pilot/runs/assisted-fill` (`{ candidateProfileId, jobListingId }`)
- **Settings**:
  - `GET /settings` & `PATCH /settings`

Playbooks in `.agent/workflows/`:
- `.agent/workflows/answer-pending-questions.md`
- `.agent/workflows/fix-ats-failure.md`

---

## 5. Non-Negotiable Safety & Truthfulness Rules

1. **Zero Past-User PII**: Never hardcode personal names, emails, phone numbers, home addresses, resume paths, or Gmail credentials anywhere in source files, tests, or docs. Every user starts on a clean slate.
2. **Truthfulness Invariant**: Never invent work experience, employers, degrees, metrics, visa/work authorization, salary expectations, or EEO demographics. If required info is missing from the candidate's profile/corpus, ask the candidate cleanly instead of guessing.
3. **Submission Safety (`FILLED != READY_TO_SUBMIT`)**: Preserve all 4 gates in `SubmissionPolicy`, `CrossFieldValidator`, `claimApplicationIdentity` atomic leases, and `submitAttemptedAt` → `SUBMISSION_UNKNOWN` crash recovery.
4. **Never Bypass CAPTCHAs or Auth Walls**: Visible CAPTCHAs or password walls always route to `NEEDS_REVIEW` for the human user.
5. **Keep UI Minimal**: Primary navigation stays uncluttered; experimental/extra workflows belong inside the `/misc` workspace.
