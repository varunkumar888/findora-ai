import fs from 'node:fs';
import { z } from 'zod';
import { extractTextFeatures } from '../ai/descriptionAnalyzer.js';
import { scoreCandidatePair, type MatchableReportInput } from '../ai/matchEngine.js';
import { compareContextSignals } from '../ai/contextAnalyzer.js';
import { extractVisualFeatures, type ExtractedVisualFeatures } from '../ai/visualAnalyzer.js';

export type EvalSplit = 'tuning' | 'validation' | 'held_out_eval';

const itemCategorySchema = z.enum([
  'electronics',
  'audio',
  'accessories',
  'bags',
  'drinkware',
  'keys_cards',
  'books_notes',
  'apparel',
  'other',
]);

const anonymizedEvalItemSchema = z
  .object({
    reportId: z.string().min(2).max(64),
    title: z.string().min(3).max(140),
    category: itemCategorySchema,
    description: z.string().min(5).max(1200),
    color: z.string().min(2).max(40),
    brand: z.string().max(60).nullable().optional(),
    model: z.string().max(60).nullable().optional(),
    campusZoneId: z.string().min(2).max(64),
    eventAt: z.string().min(4).max(64),
    hasImage: z.boolean(),
    imagePath: z.string().optional(),
    isIncompleteDescription: z.boolean().default(false),
  })
  .strict();

export const pilotLabeledPairSchema = z
  .object({
    pairId: z.string().min(2).max(64),
    split: z.enum(['tuning', 'validation', 'held_out_eval']),
    lost: anonymizedEvalItemSchema,
    found: anonymizedEvalItemSchema,
    isGenuineMatch: z.boolean(),
    isSimilarLookalike: z.boolean().default(false),
  })
  .strict();

export type PilotLabeledPair = z.infer<typeof pilotLabeledPairSchema>;

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_PATTERN = /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/;

/**
 * Enforces privacy boundaries before any donated lost/found pair enters evaluation:
 * - Rejects undeclared fields (`.strict()` schema prevents privateClueAnswer, email, address, etc.)
 * - Rejects email addresses or phone numbers inside text fields.
 */
export function validateAnonymizedEvalPairs(rawRecords: unknown[]): PilotLabeledPair[] {
  const validated: PilotLabeledPair[] = [];
  const seenIdsBySplit = new Map<string, EvalSplit>();

  for (const raw of rawRecords) {
    const parsed = pilotLabeledPairSchema.parse(raw);

    const textSample = `${parsed.lost.title} ${parsed.lost.description} ${parsed.found.title} ${parsed.found.description}`;
    if (EMAIL_PATTERN.test(textSample) || PHONE_PATTERN.test(textSample)) {
      throw new Error(
        `PRIVACY_VIOLATION: Pair ${parsed.pairId} contains email or phone PII and cannot enter evaluation.`,
      );
    }

    for (const rid of [parsed.lost.reportId, parsed.found.reportId]) {
      const prevSplit = seenIdsBySplit.get(rid);
      if (prevSplit && prevSplit !== parsed.split) {
        throw new Error(
          `SPLIT_LEAKAGE_ERROR: Report ${rid} appears across both ${prevSplit} and ${parsed.split} splits.`,
        );
      }
      seenIdsBySplit.set(rid, parsed.split);
    }

    validated.push(parsed);
  }

  return validated;
}

export interface PilotEvaluationSummary {
  splitEvaluated: EvalSplit;
  totalPairsEvaluated: number;
  positivePairsCount: number;
  negativePairsCount: number;
  isPreliminarySample: boolean;
  minimumRecommendedPairs: number;
  disclaimer: string;
  metrics: {
    precisionAt1: number | null;
    precisionAt3: number | null;
    recallAt3: number | null;
    meanReciprocalRank: number | null;
    falsePositiveRateAt60: number | null;
    falseNegativeRateAt45: number | null;
    meanLatencyMs: number | null;
  };
  byCategory: Record<string, { pairs: number; positives: number; truePositivesAt60: number; falsePositivesAt60: number }>;
  conditions: {
    missingImagePairs: { count: number; accuracyAt45: number | null };
    incompleteDescriptionPairs: { count: number; accuracyAt45: number | null };
    similarLookalikeNegatives: { count: number; rejectedBelow60: number };
  };
}

export async function evaluateLabeledPilotDataset(
  pairs: PilotLabeledPair[],
  targetSplit: EvalSplit = 'held_out_eval',
): Promise<PilotEvaluationSummary> {
  const MIN_SAMPLE = 30;
  const subset = pairs.filter((p) => p.split === targetSplit);

  if (subset.length === 0) {
    return {
      splitEvaluated: targetSplit,
      totalPairsEvaluated: 0,
      positivePairsCount: 0,
      negativePairsCount: 0,
      isPreliminarySample: true,
      minimumRecommendedPairs: MIN_SAMPLE,
      disclaimer:
        'No real-world labeled campus pilot pairs collected yet for this split. Metrics are null rather than fabricated.',
      metrics: {
        precisionAt1: null,
        precisionAt3: null,
        recallAt3: null,
        meanReciprocalRank: null,
        falsePositiveRateAt60: null,
        falseNegativeRateAt45: null,
        meanLatencyMs: null,
      },
      byCategory: {},
      conditions: {
        missingImagePairs: { count: 0, accuracyAt45: null },
        incompleteDescriptionPairs: { count: 0, accuracyAt45: null },
        similarLookalikeNegatives: { count: 0, rejectedBelow60: 0 },
      },
    };
  }

  const visualCache = new Map<string, ExtractedVisualFeatures | null>();
  async function loadImg(id: string, imgPath?: string): Promise<ExtractedVisualFeatures | null> {
    if (visualCache.has(id)) return visualCache.get(id) ?? null;
    if (!imgPath || !fs.existsSync(imgPath)) {
      visualCache.set(id, null);
      return null;
    }
    const feat = await extractVisualFeatures(fs.readFileSync(imgPath), 'image/jpeg');
    visualCache.set(id, feat);
    return feat;
  }

  // Group candidate pool cleanly inside targetSplit only (zero cross-split leakage!)
  const poolMap = new Map<string, { input: MatchableReportInput; visual: ExtractedVisualFeatures | null; text: ReturnType<typeof extractTextFeatures> }>();
  for (const p of subset) {
    if (!poolMap.has(p.found.reportId)) {
      const input: MatchableReportInput = {
        id: p.found.reportId,
        reportType: 'found',
        title: p.found.title,
        category: p.found.category,
        description: p.found.description,
        color: p.found.color,
        brand: p.found.brand ?? null,
        model: p.found.model ?? null,
        campusZoneId: p.found.campusZoneId,
        eventAt: p.found.eventAt,
      };
      poolMap.set(p.found.reportId, {
        input,
        visual: p.found.hasImage ? await loadImg(p.found.reportId, p.found.imagePath) : null,
        text: extractTextFeatures(input),
      });
    }
  }

  let positives = 0;
  let negatives = 0;
  let p1Hits = 0;
  let r3Hits = 0;
  let p3HitsTotal = 0;
  let p3RetrievedTotal = 0;
  let mrrSum = 0;
  let fpAt60 = 0;
  let fnAt45 = 0;
  let missingImgTotal = 0;
  let missingImgCorrect = 0;
  let incompleteDescTotal = 0;
  let incompleteDescCorrect = 0;
  let lookalikeCount = 0;
  let lookalikeRejected = 0;
  const latencies: number[] = [];
  const byCategory: PilotEvaluationSummary['byCategory'] = {};

  for (const pair of subset) {
    const t0 = Date.now();
    const lostInput: MatchableReportInput = {
      id: pair.lost.reportId,
      reportType: 'lost',
      title: pair.lost.title,
      category: pair.lost.category,
      description: pair.lost.description,
      color: pair.lost.color,
      brand: pair.lost.brand ?? null,
      model: pair.lost.model ?? null,
      campusZoneId: pair.lost.campusZoneId,
      eventAt: pair.lost.eventAt,
    };
    const lostVis = pair.lost.hasImage ? await loadImg(pair.lost.reportId, pair.lost.imagePath) : null;
    const lostTxt = extractTextFeatures(lostInput);

    // Pairwise direct evaluation
    const candidate = poolMap.get(pair.found.reportId)!;
    const directScore = scoreCandidatePair({
      lostReport: lostInput,
      foundReport: candidate.input,
      lostVisual: lostVis,
      foundVisual: candidate.visual,
      lostText: lostTxt,
      foundText: candidate.text,
      processingMode: 'deterministic-local',
    });

    // Pool ranking evaluation for Precision@K / Recall@K / MRR
    const ranked = Array.from(poolMap.values())
      .filter(
        (c) =>
          compareContextSignals({
            lostCategory: lostInput.category,
            foundCategory: c.input.category,
            lostZoneId: lostInput.campusZoneId,
            foundZoneId: c.input.campusZoneId,
            lostEventAt: lostInput.eventAt,
            foundEventAt: c.input.eventAt,
          }).categoryCompatible,
      )
      .map((c) => ({
        foundId: c.input.id,
        score: scoreCandidatePair({
          lostReport: lostInput,
          foundReport: c.input,
          lostVisual: lostVis,
          foundVisual: c.visual,
          lostText: lostTxt,
          foundText: c.text,
          processingMode: 'deterministic-local',
        }).rankingScore,
      }))
      .sort((a, b) => b.score - a.score);

    latencies.push(Date.now() - t0);

    const catBucket = (byCategory[pair.lost.category] ??= {
      pairs: 0,
      positives: 0,
      truePositivesAt60: 0,
      falsePositivesAt60: 0,
    });
    catBucket.pairs += 1;

    if (pair.isGenuineMatch) {
      positives += 1;
      catBucket.positives += 1;
      const idx = ranked.findIndex((r) => r.foundId === pair.found.reportId);
      const rank = idx >= 0 ? idx + 1 : null;
      if (rank === 1) p1Hits += 1;
      if (rank !== null && rank <= 3) {
        r3Hits += 1;
        p3HitsTotal += 1;
      }
      p3RetrievedTotal += Math.min(3, ranked.length);
      if (rank !== null) mrrSum += 1 / rank;
      if (directScore.rankingScore >= 60) catBucket.truePositivesAt60 += 1;
      if (directScore.rankingScore < 45) fnAt45 += 1;
    } else {
      negatives += 1;
      if (directScore.rankingScore >= 60) {
        fpAt60 += 1;
        catBucket.falsePositivesAt60 += 1;
      }
      if (pair.isSimilarLookalike) {
        lookalikeCount += 1;
        if (directScore.rankingScore < 60) lookalikeRejected += 1;
      }
    }

    const correctAt45 = pair.isGenuineMatch
      ? directScore.rankingScore >= 45
      : directScore.rankingScore < 45;

    if (!pair.lost.hasImage || !pair.found.hasImage) {
      missingImgTotal += 1;
      if (correctAt45) missingImgCorrect += 1;
    }
    if (pair.lost.isIncompleteDescription || pair.found.isIncompleteDescription) {
      incompleteDescTotal += 1;
      if (correctAt45) incompleteDescCorrect += 1;
    }
  }

  return {
    splitEvaluated: targetSplit,
    totalPairsEvaluated: subset.length,
    positivePairsCount: positives,
    negativePairsCount: negatives,
    isPreliminarySample: subset.length < MIN_SAMPLE,
    minimumRecommendedPairs: MIN_SAMPLE,
    disclaimer:
      subset.length < MIN_SAMPLE
        ? `Preliminary sample (${subset.length} < ${MIN_SAMPLE} pairs); do not claim statistical significance.`
        : 'Evaluated on held-out anonymized pilot dataset; human verification remains mandatory.',
    metrics: {
      precisionAt1: positives > 0 ? Number((p1Hits / positives).toFixed(3)) : null,
      precisionAt3: p3RetrievedTotal > 0 ? Number((p3HitsTotal / p3RetrievedTotal).toFixed(3)) : null,
      recallAt3: positives > 0 ? Number((r3Hits / positives).toFixed(3)) : null,
      meanReciprocalRank: positives > 0 ? Number((mrrSum / positives).toFixed(3)) : null,
      falsePositiveRateAt60: negatives > 0 ? Number((fpAt60 / negatives).toFixed(4)) : null,
      falseNegativeRateAt45: positives > 0 ? Number((fnAt45 / positives).toFixed(4)) : null,
      meanLatencyMs:
        latencies.length > 0
          ? Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2))
          : null,
    },
    byCategory,
    conditions: {
      missingImagePairs: {
        count: missingImgTotal,
        accuracyAt45:
          missingImgTotal > 0 ? Number((missingImgCorrect / missingImgTotal).toFixed(3)) : null,
      },
      incompleteDescriptionPairs: {
        count: incompleteDescTotal,
        accuracyAt45:
          incompleteDescTotal > 0
            ? Number((incompleteDescCorrect / incompleteDescTotal).toFixed(3))
            : null,
      },
      similarLookalikeNegatives: {
        count: lookalikeCount,
        rejectedBelow60: lookalikeRejected,
      },
    },
  };
}
