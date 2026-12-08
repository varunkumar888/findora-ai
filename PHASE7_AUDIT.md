# Findora AI — Phase 7 Codebase & Security Audit (`PHASE7_AUDIT.md`)

**Audit Date:** 2026-12-08  
**Scope:** Monorepo (`shared/`, `apps/api/`, `apps/web/`), SQLite schema/migrations `001`–`004`, auth/RBAC, image uploads, hybrid matching + evaluation, orchestration, workflows, error/fallback handling, logging, and deployment readiness.

---

## 1. Critical Issues & Deployment Blockers

1. **[CRITICAL / BLOCKER] Default HMAC Secret Fallback Permitted in Production (`apps/api/src/config.ts`)**
   - **Finding:** `loadConfig()` defaults `hmacSecret` to `'dev-only-change-me-in-production-findora-hmac-key'` even when `NODE_ENV === 'production'`. Anyone reading the repository could forge pre-auth CSRF cookies or attempt offline brute-force against `private_item_clues` HMAC digests.
   - **Fix:** Fail fast on startup (`throw new Error(...)`) whenever `nodeEnv === 'production'` and `APP_HMAC_SECRET` is unset, shorter than 32 characters, or equal to the dev default.

2. **[CRITICAL / BLOCKER] Unconditional Demo Account Seeding on Production Boot (`apps/api/src/server.ts`)**
   - **Finding:** `server.ts` unconditionally runs `seedDemoDatabase()` and `runSeedInvestigations()`, inserting known demo accounts (`student`, `finder`, `moderator` with published demo passwords) even in production deployments.
   - **Fix:** Introduce `seedDemoData: boolean` config (`SEED_DEMO_DATA=false` default when `NODE_ENV === 'production'`, `true` in non-production unless explicitly disabled).

3. **[CRITICAL] Real User Reports Can Match Against Seeded Demo Reports (`apps/api/src/orchestration/orchestrator.ts`)**
   - **Finding:** Stage 6 (`candidate_retrieval`) queries `reports WHERE report_type = ? AND deleted_at IS NULL AND status != 'archived'` without filtering on `is_demo = subject.is_demo`. Consequently, a real user report (`is_demo = 0`) can rank against `RPT-DEMO-*` items (`is_demo = 1`) and produce a mixed match tagged `PERSISTED` (`lost.is_demo === 0`).
   - **Fix:** Filter `candidate_retrieval` strictly by `AND is_demo = ?` (`subject.is_demo`) so real user reports never match synthetic demo records and vice versa.

---

## 2. High-Priority Issues

4. **[HIGH] Silent Demo Fallback & Static `"Recovery Pipeline (Demo)"` Widget on Dashboard (`apps/web/src/pages/DashboardPage.tsx`)**
   - **Finding:** When `/api/matches` or `/api/investigations` fails or returns empty, `DashboardPage` falls back silently to `DEMO_CANDIDATE_MATCHES[0]` and `DEMO_INVESTIGATIONS[0]`, masking backend failures. Additionally, `DashboardPage` still renders a hardcoded `"Recovery Pipeline (Demo)"` 4-step list.
   - **Fix:** Remove `"Recovery Pipeline (Demo)"` completely. Render explicit loading skeletons, API `ErrorNotice` + Retry on `isError`, and clean `EmptyInvestigationState` when arrays are empty (reserving demo fixtures strictly for explicitly triggered demo replay).

5. **[HIGH] Path Containment Boundary Check Missing Trailing Separator (`apps/api/src/routes/reportRoutes.ts`)**
   - **Finding:** `GET /api/images/:imageId` checks `fullPath.startsWith(path.resolve(config.uploadStorageDir))` without appending `path.sep`, allowing theoretical sibling-directory prefix confusion if `storage_key` ever contained traversal.
   - **Fix:** Normalize `storageRoot = path.resolve(config.uploadStorageDir)` and enforce `fullPath.startsWith(storageRoot + path.sep)`. Also unlink orphaned uploaded files if the subsequent DB insert fails.

6. **[HIGH] Health Check Does Not Verify SQLite Liveness (`apps/api/src/app.ts`)**
   - **Finding:** `GET /api/health` statically returns `{ ok: true }` without checking whether SQLite can actually execute queries or whether `uploadStorageDir` is accessible.
   - **Fix:** Run `SELECT 1` inside `/api/health` and verify storage directory existence; return HTTP `503` if database connectivity fails. Add `SIGTERM` graceful shutdown and `TRUST_PROXY` support (`app.set('trust proxy', 1)` when enabled behind reverse proxy).

---

## 3. Medium-Priority Issues

7. **[MEDIUM] In-Memory Rate Limiter Lacks Stale Key Pruning (`apps/api/src/middleware/rateLimit.ts`)**
   - **Finding:** `hits` map retains expired IP keys indefinitely over long uptimes.
   - **Fix:** Delete empty timestamp arrays and prune stale buckets periodically / above key threshold; document single-instance limitation vs Redis store for multi-node scaling.

8. **[MEDIUM] Small Synthetic Evaluation Benchmark Dataset (`apps/api/src/eval/runEval.ts`)**
   - **Finding:** Evaluates 10 synthetic queries × 11 candidates; reports `Precision@1`, `Recall@3`, `MRR`, and latency without `Precision@3`, `False Positive Rate`, category breakdown, missing-modality breakdown, near-duplicates, or hard negatives.
   - **Fix:** Expand benchmark to a larger diverse synthetic dataset (including missing photo/brand conditions, chronological inversions, far zones, hard negatives, and near-duplicates) while explicitly stating synthetic-only scope and absence of real-world labeled telemetry.

9. **[MEDIUM] Uncapped Browser Error Noise & AppShell Global Banner Context (`apps/web/src/components/layout/AppShell.tsx`)**
   - **Finding:** `AppShell` renders `DemoModeBanner` saying `"Demo Mode"` unconditionally on every workbench screen even when signed-in users are inspecting strictly `PERSISTED` reports/matches/recovery workflows. Also `AuthContext` probes `/api/auth/me` unauthenticated triggering browser console `401` messages unless expected; let's check `/api/auth/session` or clarify UI demo pill strictly where demo items are included (`includeDemo=true`) without calling live workflows "Demo Mode".
   - **Fix:** Rename the global subtle workbench indicator on authenticated pages or gate explicit `Demo Mode` framing only when viewing `DEMO` corpus items, keeping `DEMO` badges sharp on synthetic items.

---

## 4. Low-Priority Issues & Honest Limitations

10. **[LOW] Malware Scanning Not Implemented on Uploads**
    - **Audit Result:** Magic-byte validation + Jimp re-encoding + WebP RIFF metadata stripping + 5 MB cap + UUID filenames are implemented; AV/ClamAV malware scanning is **not** implemented and must not be claimed.
11. **[LOW] Password Reset Email Delivery Out of Scope**
    - **Audit Result:** `/api/auth/password-reset/request` hashes tokens into `password_reset_tokens` cleanly without leaking tokens in responses, but no SMTP/email provider is configured locally (`NODE_ENV` logs omit tokens safely).
12. **[LOW] Single-Process `node:sqlite` Concurrency**
    - **Audit Result:** `WAL` mode + `busy_timeout = 5000` handles single-node deployment cleanly; multi-container horizontal scaling requires moving sessions/rate-limits/DB to PostgreSQL (`db/migrations/postgres/`) + Redis.

---

## 5. Security Checklist Summary
- Password hashing: `crypto.scryptSync` + 16-byte random salt + `timingSafeEqual` (**Verified**)
- Cookies: `HttpOnly`, `SameSite=Lax`, conditional `Secure` (`NODE_ENV=production || COOKIE_SECURE=true`) (**Verified; enforced in production config**)
- CSRF: Origin check + timing-safe `X-CSRF-Token` session-bound token + HMAC-signed pre-auth cookie (**Verified**)
- Private evidence & clues: `private_item_clues` never joined in public DTOs; private images require auth + owner/uploader/moderator check + `X-Content-Type-Options: nosniff` (**Verified**)
- RBAC & IDOR: Server-enforced on reports, verifications, handovers, notifications, moderation, and investigations (**Verified**)
