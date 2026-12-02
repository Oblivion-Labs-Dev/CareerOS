# Zapply — Claude Code Guide

Read [`AGENTS.md`](./AGENTS.md) first for architecture, API endpoints, and safety invariants.

## When Assisting the User Live
1. **Before assuming anything about the candidate**, fetch live profile facts from `GET /persona/profiles` (or `GET /misc/accomplishments`) rather than guessing.
2. **Answering Unresolved ATS Questions**: Follow [`.agent/workflows/answer-pending-questions.md`](./.agent/workflows/answer-pending-questions.md) to fetch pending question groups (`GET /pilot/questions/pending`), ground answers strictly in the candidate's profile & STAR corpus, ask the user before setting missing/sensitive fields (salary, visa, EEO), and submit via `POST /pilot/questions/answer`.
3. **Fixing Failing ATS Forms / Crashed Runs**: Follow [`.agent/workflows/fix-ats-failure.md`](./.agent/workflows/fix-ats-failure.md) to inspect `GET /misc/diagnostics` and `GET /ledger/entries`, diagnose `backend/src/pilot/` issues, verify with `vitest` + `typecheck` + `build`, and keep `SUBMISSION_UNKNOWN` safety intact.
4. **Verify Every Code Edit**:
   - `npm --prefix backend run typecheck && npm --prefix backend run build && npm --prefix backend run test`
   - `npm --prefix frontend run lint && npm --prefix frontend run build`
