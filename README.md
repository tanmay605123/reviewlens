# ReviewLens

**Compare research papers side by side and write literature reviews where every sentence links to its exact source passage.**

Built for school, UG, PG, PhD scholars, supervisors, and researchers — with a strong focus on Indian students (`Simple` / `Standard` / `Expert` explain modes + हिन्दी explanations).

## Architecture

```mermaid
flowchart LR
  Web["Web App (Next.js + Tailwind)"] --> API["FastAPI Backend (/api/v1)"]
  Mobile["Mobile App (Expo React Native)"] --> API
  Shared["@reviewlens/shared (Types, Tokens, API Client)"] --> Web
  Shared --> Mobile
  API --> DB["PostgreSQL + pgvector (SQLite fallback in dev)"]
  API --> Jobs["Redis + Worker (inline fallback in dev)"]
  API --> PDF["GROBID + PyMuPDF + Tesseract OCR"]
  API --> AI["Claude API (env-configured) + Embeddings"]
  API --> Scholarly["Crossref / OpenAlex / Semantic Scholar / arXiv / PubMed"]
  API --> Storage["S3-compatible / Supabase Storage (local fallback)"]
```

## Monorepo Layout

- `apps/web` — Next.js App Router, TypeScript strict, Tailwind CSS v4, shadcn-compatible accessible primitives
- `apps/mobile` — Expo React Native (Expo Router), TypeScript strict, bottom tabs + swipe comparison cards
- `apps/api` — Python FastAPI backend (`uv`), Pydantic Settings, Ruff, Pytest
- `packages/shared` — Shared domain types, design tokens, constants, and typed `/api/v1` API client

## Prerequisites

- Node.js `>= 20` and npm `>= 10`
- Python `>= 3.12` and [`uv`](https://docs.astral.sh/uv/)
- Optional (for full Postgres + pgvector + Redis + GROBID stack): Docker

## Quick Start (Local)

1. Copy environment template:
   ```bash
   cp .env.example .env
   ```
   (Never commit real secrets. All keys remain empty in `.env.example`.)

2. Install JS dependencies and build shared package:
   ```bash
   npm install
   npm run build:shared
   ```

3. Start optional infrastructure (Postgres + pgvector + Redis):
   ```bash
   docker compose up -d
   # Include GROBID PDF parser:
   docker compose --profile full up -d
   ```

4. Install Python dependencies and start FastAPI backend:
   ```bash
   cd apps/api
   uv sync
   uv run uvicorn app.main:app --reload --port 8000
   ```
   OpenAPI docs: `http://localhost:8000/api/v1/docs`

5. Start the Next.js web app:
   ```bash
   npm run dev:web
   ```
   Open `http://localhost:3000`.

6. Start the Expo mobile app:
   ```bash
   npm run dev:mobile
   ```

## Scripts

| Command | Action |
|---|---|
| `npm run build:shared` | Compile `@reviewlens/shared` |
| `npm run build:web` | Build shared package + Next.js web app |
| `npm run typecheck` | TypeScript strict check across shared, web, mobile |
| `npm run test:api` | Run FastAPI pytest suite |
| `npm run lint:api` | Run Ruff linter on `apps/api` |
| `npm run format:check` | Check Prettier formatting |

## Deployment Targets

- **Web (`apps/web`)**: Vercel — set root directory to `apps/web`, configure `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **API (`apps/api`)**: Railway or Render — deploy with `apps/api/Dockerfile`, set `DATABASE_URL`, `REDIS_URL`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `GROBID_URL`, and Razorpay webhook secrets.
- **Mobile (`apps/mobile`)**: Expo EAS (`eas build`) — set `EXPO_PUBLIC_API_URL` in EAS build profiles.

## Build Phases

- [x] **Phase 1**: Monorepo setup (`apps/web`, `apps/mobile`, `apps/api`, `packages/shared`) and design system
- [x] **Phase 2**: Auth, database, file upload, parsing pipeline
- [x] **Phase 3**: Extraction, passages, embeddings, matrix (MVP)
- [x] **Phase 4**: Review generation with source linking, export
- [x] **Phase 5**: Trust layer, smart comparison, review studio
- [x] **Phase 6**: Insights, learning tools, collaboration
- [x] **Phase 7**: Mobile app screens reusing the API
- [x] **Phase 8**: Payments, polish, accessibility pass, tests, deployment
