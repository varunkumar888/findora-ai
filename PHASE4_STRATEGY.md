# Findora AI — Phase 4 Strategy & Architecture Plan

## 1. Problem Being Solved
Phase 3 established secure authentication, isolated private clues, hardened image uploads, and SQLite persistence. However, `/matches` and `/workspace` currently display static demo fixtures, and newly submitted lost/found reports are not automatically analyzed or matched. Phase 4 replaces static match data with a **real, explainable, multi-signal hybrid AI investigation engine** that works cleanly with **zero paid API keys** while supporting an optional multimodal Gemini adapter.

## 2. Technical Approach
Implement a modular, independently testable pipeline inside `apps/api/src/ai/`:
1. **Visual Intelligence (`visualAnalyzer.ts`):**
   - Decodes uploaded JPEG/PNG/WebP buffers via `jimp` (and analyzes seeded demo photos stored on disk).
   - Computes 64-bit `dHash` perceptual fingerprints, 16-bin HSV color histograms, top-3 dominant hex colors, edge/sharpness variance, brightness exposure, and an `imageQualityScore`.
   - Compares candidate image pairs via normalized Hamming similarity (`0.55`) + HSV histogram cosine similarity (`0.45`), adjusting gracefully for quality/exposure differences while documenting rotation/viewpoint limitations.
2. **Description & Attribute Intelligence (`descriptionAnalyzer.ts`):**
   - Sanitizes untrusted user descriptions against prompt-injection directives.
   - Extracts structured attributes (`brand`, `color`, `material`, `itemType`, `distinctiveMarks`) using domain lexicons + rare-token weighting (distinctive decals/engravings weigh more than generic adjectives).
   - Computes lexical-distributional similarity (`BM25-weighted TF-IDF` + `character 3-gram cosine similarity`) as a deterministic baseline—explicitly labeled as lexical/distributional rather than deep neural embeddings when no external embedding model is configured.
3. **Context Intelligence (`contextAnalyzer.ts`):**
   - Evaluates category compatibility matrix (exact `100`, adjacent `55`, unrelated `0`).
   - Runs shortest-path BFS across the deterministic **Campus Zone Graph** (`walkingMinutes`).
   - Evaluates temporal sequence (`foundAt >= lostAt - 15m` grace window) and flags chronological inversions as explicit conflicting evidence.
4. **Explainable Match Ranker (`matchEngine.ts`):**
   - Combines 6 decomposed signals (`visual`, `description`, `category`, `location`, `brand_attributes`, `time`) with **missing-data-aware weight redistribution** (absent photos/brands are marked `missing` and redistributed rather than scored `0`).
   - Separates **Similarity Scores**, **Overall Ranking Score (0–100)**, **Confidence Band (`low`/`medium`/`high`)**, and **Human Ownership Verification** (AI never approves ownership).
   - Generates structured `whyRankedHigh`, `needsHumanVerification`, `supportingSignals`, `conflictingSignals`, and `missingInformation`.
5. **Optional External Model Adapter (`aiProvider.ts`):**
   - Defines an explicit `AiEnhancementProvider` interface. Defaults to `deterministic-local`; if `GEMINI_API_KEY` is supplied, optionally enriches attribute extraction / explanation phrasing via validated JSON schemas (`Zod`) while stripping PII and isolating private clues.
6. **Persistence (`002_phase4_matching.sql`):**
   - Adds `report_visual_features`, `report_text_features`, `investigation_runs`, `investigation_stages`, and `candidate_matches` tables in SQLite.
   - Seeds real computed analysis for the demo corpus (`RPT-DEMO-L419`, `RPT-DEMO-F901`, etc., using the real generated headphone JPGs!) and automatically runs the pipeline whenever new reports or images are created.

## 3. High-Value Differentiators
1. **Interactive Evidence Relationship Graph (`EvidenceGraph.tsx`):** Visualizes real DB relationships linking Lost Reports, Found Reports, Shared Attributes/Marks, Spatiotemporal Transitions, Candidate Matches, and Verification Outcomes.
2. **8-Stage Auditable Investigation Pipeline:** Real stage outputs (`Intake`, `Image Analysis`, `Description Analysis`, `Context Analysis`, `Candidate Retrieval`, `Match Ranking`, `Evidence Comparison`, `Human Verification`) persisted per report.
3. **Reproducible Labeled Benchmark (`runEval.ts`):** Measures `Precision@1`, `Precision@3`, `Recall@3`, `MRR`, false positives, and false negatives honestly on labeled campus scenarios.

## 4. Dependencies & Risks
- **Dependencies:** Existing `jimp`, `zod`, `node:sqlite`, `lucide-react`, `@tanstack/react-query` — **zero bloated new dependencies required**.
- **Risks & Mitigations:**
  - *Risk:* `jimp` alone cannot decode WebP natively for pixel analysis if someone uploads WebP. *Mitigation:* Gracefully mark WebP visual feature extraction as unsupported (`visual: missing` or filename/size fallback) without crashing uploads, and document this clearly.
  - *Risk:* Synthetic scores mistaken for probabilities. *Mitigation:* Explicit UI & API nomenclature (`rankingScore`, `confidenceLevel`, non-calibrated disclaimer).
  - *Risk:* Prompt injection or private clue leakage into matching/LLM prompts. *Mitigation:* Matching queries NEVER read `private_item_clues`.

## 5. Acceptance Criteria & Evaluation Methodology
- Every signal module (`visual`, `description`, `context`, `attribute`) has dedicated unit tests.
- Integration tests verify end-to-end report -> matching -> persisted `candidate_matches` + `investigation_stages` + zero private clue leakage.
- Evaluation script (`npm --workspace=apps/api run eval`) reports actual measured `Precision@1`, `Precision@3`, `Recall@3`, `MRR`, latency, and failure cases on >= 12 labeled queries.
- Frontend `/matches` and `/workspace` load real API data (`GET /api/matches`, `GET /api/investigations`) and render the Evidence Graph + Stage Pipeline cleanly on desktop and mobile.
