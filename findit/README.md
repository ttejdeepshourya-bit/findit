# FindIt AI — Intelligent Lost & Found Platform

## Project Overview

**FindIt AI** is a centralized, privacy-first Lost & Found recovery platform built for universities, public venues, event organizers, and local communities. It pairs multimodal AI matching with private ownership verification, a deterministic 6-agent workflow, and coordinator-supervised physical desk handovers.

## Problem Statement

Traditional lost-and-found desks rely on unindexed spreadsheets, physical binders, or public bulletin boards where posting photographs of wallets, ID cards, or electronics creates privacy risks and invites fraudulent claims.

## Proposed Solution

FindIt AI separates **discovery** from **ownership proof**:
1. **Weighted Multi-Signal Matching** surfaces candidate matches across images, semantic descriptions, categories, campus zones, timestamps, and brand/color cues—explicitly labeled as ranking scores rather than ownership proof.
2. **Private Ownership Verification** keeps sensitive notes concealed and generates non-leading questions from undisclosed details.
3. **Deterministic Human Oversight** ensures AI never auto-approves high-value items (Electronics, Wallets, ID Cards) or conflicting reports without administrator review.

## Features

- **Landing Page & Public Catalog**: Hero showcase, live platform metrics, AI scoring breakdown, recent recoveries, demo testimonials, FAQ, and debounced multi-filter search with pagination.
- **Lost & Found Intake Forms**: Validated submission forms with multi-photo upload (`JPEG/PNG/WebP` magic-byte verified), 9 structured categories, date/time/location fields, and confidential verification notes.
- **Weighted AI Matching Engine**: Configurable 6-signal weighted scoring (default: Image 30%, Description 25%, Category 15%, Location 10%, Date/Time 10%, Brand/Color 10%).
- **6-Agent Workflow**:
  - **Agent 1 — Report Analysis Agent**: Extracts tags, brand/color hints, and embeddings (`gemini-4-hydrogen` + `gemini-embedding-2`).
  - **Agent 2 — Matching Agent**: Ranks open opposite-type reports and explains matching characteristics and differences.
  - **Agent 3 — Verification Agent**: Generates private questions and evaluates claimant answers against confidential notes.
  - **Agent 4 — Notification Agent**: Dispatches in-app match, verification, and recovery alerts.
  - **Agent 5 — Recovery Coordination Agent**: Schedules safe collection desk pickups and tracks dual-party handover confirmations.
  - **Agent 6 — Admin Review Agent**: Flags high-value items, low confidence scores, and timeline conflicts for human approval.
- **User & Admin Dashboards**: Personalized user workspace plus backend-enforced Admin Console for claim review, weight tuning, user management, and immutable audit logs.

## Technology Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, Motion (Framer Motion), Lucide React
- **Backend**: Node.js + Express + `tsx` (`server.ts`)
- **Database**: Persistent SQLite (`node:sqlite`, `data/findit.db`) in local runtime + production PostgreSQL/Supabase schema & RLS scripts (`supabase/schema.sql`, `supabase/rls_policies.sql`)
- **AI**: Google GenAI SDK (`@google/genai`) using `gemini-4-hydrogen` and `gemini-embedding-2` with deterministic fallback

## Folder Structure

```text
├── server.ts                  # Express server, REST API routes, safe upload serving, Vite SSR/dev middleware
├── server/
│   ├── db.ts                  # Database schema, indexes, and labeled demo dataset
│   ├── auth.ts                # scrypt password hashing, HMAC Bearer/cookie auth, RBAC, rate limiting
│   ├── gemini.ts              # Server-side @google/genai integration
│   └── agents.ts              # 6-agent workflow orchestration & audit logging
├── src/
│   ├── types/domain.ts        # Shared TypeScript interfaces & categories
│   ├── lib/matching.ts        # Pure configurable weighted matching engine
│   ├── lib/workflow.ts        # Deterministic state machine, validation & privacy sanitization
│   ├── lib/matching.test.ts   # Automated node:test unit tests
│   ├── lib/api.ts             # Typed frontend API client
│   └── components/            # Modular UI screens (Landing, Browse, ReportForm, Dashboards, Modals)
├── supabase/
│   ├── schema.sql             # PostgreSQL schema for external Supabase deployment
│   └── rls_policies.sql       # Row Level Security policies
└── docs/API.md                # REST API endpoint reference
```

## Installation & Local Development

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (optional: deterministic fallback activates if omitted)
npm run dev
```

Open `http://localhost:3000`. Use **Sign In → Sign in with Google**, **Interactive Demo Mode** (`Demo Student` or `Demo Admin`), or register an email/password account.

## Environment Variables

- `GEMINI_API_KEY` — Server-side Gemini API key (never exposed to browser)
- `APP_URL` — Hosting base URL
- `SESSION_SECRET` — Optional HMAC signing secret (random 256-bit fallback generated per boot if unset)

## Testing

```bash
# Run pure logic, matching engine, state machine & privacy tests
npm test

# Type-check & production build check
npm run lint
npm run build
```

## Deployment

- **Vercel Full-Stack Deployment (Recommended for Hackathon Hosting)**:
  1. Deploy with the included `vercel.json` and `api/[...route].ts` (routes `/api/*` and `/uploads/*` to Express serverless while serving `dist/` for the SPA; `engines.node` is set to `22.x`).
  2. In **Vercel Project Settings → Environment Variables**, set `SESSION_SECRET` (at least 16 random characters) and optionally `GEMINI_API_KEY`.
  3. In **Firebase Console → Project (`gen-lang-client-0818777958`) → Authentication → Settings → Authorized domains**, click **Add domain** and add your deployed Vercel hostname (e.g. `your-app.vercel.app`) so **Sign in with Google** is permitted on your live URL.
- **Full-Stack Node Deployment**: Run `npm run build` followed by `npm start` (`tsx server.ts` serving `dist/` and `/api/*` on port 3000).
- **External Supabase Setup**: Apply `supabase/schema.sql` and `supabase/rls_policies.sql` in the Supabase SQL Editor if migrating from local SQLite to hosted Supabase PostgreSQL.
