# Findora AI — The Lost & Found Detective

> **Your Campus. Your Belongings. Found Intelligently.**

Findora AI is a privacy-preserving, multi-agent Campus Lost & Found Detective platform that actively investigates lost and found reports, correlates visual, semantic, and spatiotemporal campus evidence, verifies true ownership without leaking private clues, and coordinates safe recoveries.

## Core Capabilities
- **Multi-Agent Investigation Pipeline:** Explicit orchestrator coordinating 6 specialized agents (`VisionDetective`, `SemanticDetective`, `ContextDetective`, `MatchIntelligenceAgent`, `OwnershipVerificationAgent`, `NotificationAgent`) with persisted execution logs, retries, and evidence records.
- **Hybrid Matching Engine:** Fuses visual color/perceptual-hash similarity (or Gemini multimodal vision when `GEMINI_API_KEY` is configured), semantic text vectors & attribute extraction, campus zone graph proximity, and temporal compatibility with missing-data-aware normalization.
- **Privacy-Preserving Verification:** Protects private ownership clues in isolated storage, generates non-leaking verification prompts, enforces 3-attempt limits, and escalates high-value or disputed items to Campus Moderators.
- **Dedicated Demo Mode:** Clearly labeled synthetic campus investigation scenarios enabling judges to explore lost/found matching, live detective runs, verification success/failure, handover, and moderation end-to-end.

## Planned Repository Structure
- `apps/web` — React + TypeScript + Vite + Tailwind CSS frontend
- `apps/api` — Node.js 22 + Express + TypeScript backend & agent orchestrator (`node:sqlite` + PostgreSQL/pgvector migration parity)
- `shared` — Shared TypeScript types, Zod schemas, and campus zone graph constants
- `db/migrations/postgres` — PostgreSQL + `pgvector` + RLS deployment schema

## Documentation Index
- [PROJECT_PLAN.md](./PROJECT_PLAN.md) — Product vision, phase roadmap, and risk mitigations
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture, agent pipeline, 18-table DB schema, security design
- [DECISIONS.md](./DECISIONS.md) — Architectural decision records
- [IMPLEMENTATION_STATUS.md](./IMPLEMENTATION_STATUS.md) — Current phase progress and known constraints
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Typography scale, color tokens, user journeys, and forensic UI architecture
- [API.md](./API.md) — Backend REST API contracts, CSRF/session rules, and error format
- [.env.example](./.env.example) — Environment configuration reference
- [PHASE8_PILOT_PLAN.md](./PHASE8_PILOT_PLAN.md) — Pre-deployment pilot audit, blockers, and human decisions
- [PILOT_USER_GUIDE.md](./PILOT_USER_GUIDE.md) — Participant onboarding and safe recovery guide
- [PILOT_MODERATOR_GUIDE.md](./PILOT_MODERATOR_GUIDE.md) — Moderator review, dispute handling, and audit guide
- [PILOT_METRICS.md](./PILOT_METRICS.md) — Zero-PII pilot success metric definitions
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Hosting, reverse proxy, TLS/cookies, backup/restore, secret rotation, and container guide
- [PRODUCTION_CHECKLIST.md](./PRODUCTION_CHECKLIST.md) — Security, observability, and operational readiness checklist
- [PHASE7_AUDIT.md](./PHASE7_AUDIT.md) — Full Phase 7 audit findings and mitigations
- [TESTING.md](./TESTING.md) — Automated testing, security checks, and matching evaluation plan

## Quick Start (Full-Stack Phase 3)
```bash
npm install
npm run build:api
npm run dev:api   # Terminal 1: Express + SQLite API on http://localhost:3001
npm run dev:web   # Terminal 2: Vite frontend on http://localhost:5173 (proxies /api)
```
Verified workspace scripts:
- `npm run typecheck` — Type-check `shared`, `apps/web`, and `apps/api`
- `npm run lint` — ESLint across `apps/` and `shared/`
- `npm run test:api` — Backend unit + integration tests (real temp SQLite DB)
- `npm run test:web` — Frontend Vitest + Testing Library tests
- `npm --workspace=apps/api run eval` — Reproducible matching evaluation benchmark (`Precision@1`, `Recall@3`, `MRR`, latency)
- `npm run build:api` & `npm run build:web` — Production builds

## Phase 4–7 Orchestration, Security & Evaluation Summary
- **10-Stage State Machine (`InvestigationOrchestrator`):** Manages `request_received` through `investigation_completion` across explicit workflow states (`queued`, `validating`, `analyzing`, `retrieving_candidates`, `ranking`, `assembling_evidence`, `completed`, `completed_with_warnings`, `failed`, `cancelled`) with SQLite persistence (`003_phase5_orchestration.sql` + `004_phase6_workflows.sql`), bounded retries + jitter, per-stage timeouts, cancellation, idempotency deduplication, strict `is_demo` isolation, and startup crash recovery.
- **Signals:** Visual (`64-bit dHash` + `16-bin HSV` palette + `qualityScore`), Description (prompt-injection sanitization + TF-IDF + char 3-gram + distinctive-mark weighting + optional schema-validated Gemini enrichment), Context (Campus Zone Graph shortest walk + chronological plausibility), and Attributes (color/brand/material matching & contradiction penalties).
- **Measured Synthetic Benchmark (`runEval.ts`, 18 queries × 18 candidates, 92 negative pairs, `deterministic-local`, `$0.00` API cost):** The latest local run measured `Precision@1 = 1.0`, `Precision@3 = 0.283` (max 1 ground truth in top 3), `Recall@3 = 1.0`, `MRR = 1.0`, `FalsePositiveRate@60 = 0`, `meanLatencyMs = 22.78 ms`, `p95LatencyMs = 397 ms`, and `Q9-TIME-INVERSION-EDGE` remained a low-confidence/false-negative edge case. Synthetic benchmark results are **not** proof of real-world accuracy; real-world field telemetry is unavailable locally.

## Database Migrations & Backup Strategy
- Migrations live in `apps/api/src/db/migrations/` (`001`–`004`) and run transactionally on API startup via `schema_migrations` (`PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`).
- Backup: With SQLite WAL mode, copy consistent snapshots using SQLite's online backup (`sqlite3 data/findora.sqlite ".backup 'backup.sqlite'"`) or stop the API server before archiving `data/findora.sqlite` alongside `storage/uploads/`.

## Status
Completed **Phases 0–8**. Container packaging (`Dockerfile`, `docker-compose.yml`), WAL hot backup + isolated restore verification (`ops/backupRestore.ts`), privacy-safe pilot evaluation harness (`eval/pilotEvalHarness.ts`), zero-PII aggregate pilot telemetry (`GET /api/moderation/pilot-metrics`), offline/expired-session UX resilience, and pilot operational guides are complete. External cloud deployment and real-world user evaluation await target host credentials and pilot launch approval.
