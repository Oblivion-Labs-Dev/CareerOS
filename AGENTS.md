# CareerOS Agent Guide (v2 — Lunova)

## Shared Working Agreements

Keep work grounded in the repository, verify every change with real commands and outputs, never weaken safety checks to make tests pass, and never commit secrets or personal data.

## Source of Truth: GitHub Issues & Project

GitHub Issues and the [CareerOS Development project](https://github.com/orgs/Oblivion-Labs-Dev/projects/3) track active development (`Backlog -> Todo -> In Progress -> Review -> Done`).

- Read the full issue and comments before starting work.
- Stay strictly within the issue's scope; open follow-up issues for unrelated findings.
- Record decisions, verified checks, and blockers in issue comments so any agent can continue cleanly.

## Repository Layout (v2)

- `backend/` — NestJS 10 + TypeScript + Playwright API (`npm ci`, `npm run typecheck`, `npm run build`, `npm run start:dev`).
- `frontend/` — React 19 + Vite 8 + Tailwind CSS 4 web app (`npm ci`, `npm run lint`, `npm run build`, `npm run dev`).
- `infra/` — Oracle VM deploy scripts and systemd unit (`lunova-backend.service`).
- `evals/` — AI Engineer JD corpus taxonomy, resume reviewer, and reference template (ported from v1).
- `scripts/resume_highlighter.py` — standalone resume visual highlighter (ported from v1).
- v1 (Python FastAPI + pnpm monorepo) is archived on branch `archive/v1-main`.

## Development Lifecycle

1. **Understand:** Inspect git status, relevant files, and existing patterns before editing.
2. **Surface design decisions:** Pause and ask before making significant data-model, architecture, API contract, auth, or dependency changes.
3. **Implement:** Make the smallest reasonable change following existing module conventions.
4. **Verify:** Run relevant checks (`backend`: `npm run typecheck && npm run build`; `frontend`: `npm run lint && npm run build`; `python3 -m py_compile` for touched Python scripts).
5. **Review:** Inspect `git diff` to confirm no unrelated edits, secrets, or generated artifacts remain.

## Application & Privacy Safety

- Never trigger live job applications from tests or ad-hoc scripts. Only run gated autopilot/live-apply paths with explicit user approval.
- Never invent or guess answers to sensitive, unsupported, or ambiguous application questions — route them to human review.
- Preserve duplicate-submission guards and verify terminal confirmation receipts rather than trusting HTTP acceptance or button clicks alone.
- **Public repo — never commit:** local environment files, credentials, tokens, browser sessions, `data/`, `backend/data/`, private resumes, or application logs.
