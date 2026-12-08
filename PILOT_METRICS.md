# Findora AI — Campus Pilot Success Metrics (`PILOT_METRICS.md`)

**Status:** Measurement definitions & zero-PII backend aggregation live (`GET /api/moderation/pilot-metrics`). **No pilot users have been enrolled yet; no fabricated metrics are reported.**

---

## 1. Tracked Pilot Metrics & Exact Definitions

All automated SQLite counts filter strictly on `is_demo = 0` (`USR-DEMO-%` and `RPT-DEMO-%` excluded).

| Metric | Operational Definition | Data Source |
| :--- | :--- | :--- |
| **Registered Users** | Count of non-deleted `users` excluding seeded demo accounts | `GET /api/moderation/pilot-metrics` (`registeredUsers`) |
| **Lost Reports** | Non-deleted `reports` (`report_type = 'lost'`, `is_demo = 0`) | `GET /api/moderation/pilot-metrics` (`lostReports`) |
| **Found Reports** | Non-deleted `reports` (`report_type = 'found'`, `is_demo = 0`) | `GET /api/moderation/pilot-metrics` (`foundReports`) |
| **Potential Matches** | Persisted `candidate_matches` pairs (`is_demo = 0`) | `GET /api/moderation/pilot-metrics` (`potentialMatches`) |
| **Moderator-Reviewed Claims** | `verification_sessions` (`is_demo = 0`) with non-null `reviewed_at` | `GET /api/moderation/pilot-metrics` (`moderatorReviewedClaims`) |
| **Verified Ownership Claims** | `verification_sessions` (`is_demo = 0`, `status = 'verified'`) | `GET /api/moderation/pilot-metrics` (`verifiedClaims`) |
| **Completed Recoveries** | `handovers` (`status = 'completed'`, both parties confirmed) | `GET /api/moderation/pilot-metrics` (`completedRecoveries`) |
| **Cancelled Recoveries** | `handovers` (`status = 'cancelled'`) | `GET /api/moderation/pilot-metrics` (`cancelledRecoveries`) |
| **Disputed Recoveries** | `handovers` (`status = 'disputed'`) | `GET /api/moderation/pilot-metrics` (`disputedRecoveries`) |
| **Median Time: Report -> Potential Match** | Median seconds between lost report `created_at` and first match `created_at` | `medianSecondsToMatch` |
| **Median Time: Report -> Recovery** | Median hours between lost report `created_at` and completed handover `updated_at` | `medianHoursToRecovery` |
| **False Positive Reports** | Fraction of non-matching candidate pairs scored `>= 60` (evaluated on voluntarily donated labeled pilot pairs via `pilotEvalHarness.ts`) | Held-out pilot dataset |
| **User-Reported Problems** | Count & anonymized summary of pilot feedback tickets / usability issues collected manually during pilot | Moderator pilot log (manual) |

---

## 2. Privacy & Honest Reporting Rules
- Aggregate API telemetry returns integer counts and medians only — **zero emails, names, campus IDs, titles, clues, or report bodies**.
- Synthetic benchmark metrics (`runEval.ts`) must never be mixed into pilot outcome tables.
- Small samples (`N < 30` pairs/incidents) must be labeled **preliminary**.

## 3. Latest Verified Synthetic Baseline

- Dataset: 18 queries × 18 candidates, 92 negative candidate pairs
- Processing mode: deterministic-local
- Precision@1: 1.000
- Precision@3: 0.283
- Recall@3: 1.000
- MRR: 1.000
- False-positive rate at 60: 0
- Mean latency: 22.78 ms
- P95 latency: 397 ms

This section is synthetic only and is **not** a real-world pilot result.
