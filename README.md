# CareerOS (v2 — Lunova)

A streamlined job discovery, matching, tracking, outreach, and application workspace by Oblivion Labs.

> **Branch note:** CareerOS v1 (Python FastAPI + pnpm monorepo) is preserved intact on the `archive/v1-main` branch. `main` now tracks the simplified v2 (Lunova) architecture from `v2/lunova-simple-ui`.

## Architecture

| Directory | Stack | Purpose |
|---|---|---|
| `backend/` | NestJS 10, TypeScript, Playwright | Modular API (`compass`, `conduit`, `deferred`, `herald`, `ledger`, `oracle`, `outreach`, `persona`, `pilot`, `recall`, `scout`, `vigil`) |
| `frontend/` | React 19, Vite 8, Tailwind CSS 4 | Single-page UI (`About`, `Analytics`, `Applications`, `Autopilot`, `Dashboard`, `Jobs`, `Matches`, `Outreach`, `Profile`, `Recall`) |
| `infra/` | Shell, systemd | Oracle VM deployment scripts and `lunova-backend.service` |
| `evals/` | Python, JSON, HTML/PDF | AI Engineer JD corpus taxonomy, resume reviewer, and reference template (ported from v1) |
| `scripts/resume_highlighter.py` | Python | Reusable resume visual highlighter utility (ported from v1) |
| `.agents/skills/resume-visual-highlighter/` | Markdown | Agent skill docs for resume visual highlighting (ported from v1) |

## Quick Start

### Backend (port `3000`)

```bash
cd backend
npm ci
npm run start:dev
```

Useful scripts:
- `npm run typecheck` — TypeScript check (`tsc --noEmit`)
- `npm run build` — NestJS production build (`dist/`)
- `npm run seed:profile` / `npm run seed:scout` — local seed scripts

### Frontend (port `5173`, proxies `/api` -> `http://localhost:3000`)

```bash
cd frontend
npm ci
npm run dev
```

Useful scripts:
- `npm run lint` — `oxlint`
- `npm run build` — `tsc -b && vite build`

## Data & Privacy

Do not commit local environment files, `data/`, `backend/data/`, private resumes, browser sessions, or credentials. This repository is public.
