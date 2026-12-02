# Zapply Architecture

Restructured on branch `refactor/zapply` (branched from CareerOS `main`), consolidating CareerOS's Python/FastAPI + Next.js monorepo into a clean two-package TypeScript workspace:

```
zapply/
├── backend/                  # NestJS 10 API + native node:sqlite WAL + Playwright
│   └── src/
│       ├── database/         # SQLite WAL engine, schema, atomic posting leases
│       ├── settings/         # UI-configurable LLM, Gmail IMAP/SMTP & Explorium secrets
│       ├── persona/          # Empty clean-slate profiles, PDF/DOCX resume parser, multi-resume store
│       ├── scout/            # 13 ATS connectors, 3-tier dedup, 3-strike freshness, Levels.fyi pay
│       ├── compass/          # Deterministic Role-Shape Scorer & user-configured filters
│       ├── recall/           # Evidence-grounded AnswerResolver + demographic self-ID safety
│       ├── pilot/            # 4-gate SubmissionPolicy, CrossFieldValidator, Assisted Fill, Daily Campaign
│       ├── ledger/           # Applications tracker, crash recovery, SubmissionReceipts, Gmail sync
│       ├── outreach/         # Candidate-grounded cold outreach drafting & discovery
│       └── misc/             # Retained CareerOS/Lunova workspace (Story Corpus, Tailor, Cover Letters, Referrals, Markets, Prep, Diagnostics)
└── frontend/                 # Vite + React 19 + Botanical Jade 2.5D UI
```
