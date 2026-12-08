import type {
  ConfidenceLevel,
  EvidenceSignal,
  ItemCategory,
  ProcessingMode,
  ScoreComponent,
} from '@findora/shared';
import {
  compareVisualFeatures,
  type ExtractedVisualFeatures,
} from './visualAnalyzer.js';
import {
  compareTextFeatures,
  type ExtractedTextFeatures,
} from './descriptionAnalyzer.js';
import { compareContextSignals } from './contextAnalyzer.js';

export interface MatchableReportInput {
  id: string;
  reportType: 'lost' | 'found';
  title: string;
  category: ItemCategory;
  description: string;
  color: string;
  brand: string | null;
  model: string | null;
  campusZoneId: string;
  eventAt: string;
}

export interface ScoredCandidateOutput {
  rankingScore: number;
  confidenceLevel: ConfidenceLevel;
  scoreComponents: ScoreComponent[];
  matchingAttributes: string[];
  supportingSignals: EvidenceSignal[];
  conflictingSignals: EvidenceSignal[];
  missingEvidence: string[];
  whyRankedHigh: string;
  needsHumanVerification: string;
  recommendedAction: string;
}

const BASE_WEIGHTS = {
  visual: 0.3,
  semantic: 0.25,
  category: 0.15,
  location: 0.1,
  brand: 0.1,
  time: 0.1,
} as const;

export function scoreCandidatePair(params: {
  lostReport: MatchableReportInput;
  foundReport: MatchableReportInput;
  lostVisual: ExtractedVisualFeatures | null;
  foundVisual: ExtractedVisualFeatures | null;
  lostText: ExtractedTextFeatures;
  foundText: ExtractedTextFeatures;
  processingMode: ProcessingMode;
}): ScoredCandidateOutput {
  const { lostReport, foundReport, lostVisual, foundVisual, lostText, foundText } = params;

  const visualCmp = compareVisualFeatures(lostVisual, foundVisual);
  const textCmp = compareTextFeatures(lostText, foundText);
  const ctxCmp = compareContextSignals({
    lostCategory: lostReport.category,
    foundCategory: foundReport.category,
    lostZoneId: lostReport.campusZoneId,
    foundZoneId: foundReport.campusZoneId,
    lostEventAt: lostReport.eventAt,
    foundEventAt: foundReport.eventAt,
  });

  // Brand & distinctive attribute signal: if both lack brand and distinctive marks, treat as missing
  const hasBrandComparison = Boolean(
    lostText.extractedAttributes.brand && foundText.extractedAttributes.brand,
  );
  const hasAnyAttributeComparison =
    hasBrandComparison ||
    textCmp.distinctiveMatches.length > 0 ||
    textCmp.conflictingAttributes.length > 0;

  const rawSignals: Array<{
    key: ScoreComponent['key'];
    label: string;
    baseWeight: number;
    score: number | null;
    rationale: string;
  }> = [
    {
      key: 'visual',
      label: 'Visual Similarity',
      baseWeight: BASE_WEIGHTS.visual,
      score: visualCmp.visualScore,
      rationale:
        visualCmp.visualScore !== null
          ? `dHash similarity ${Math.round((visualCmp.dhashSimilarity ?? 0) * 100)}% (Δ=${visualCmp.dhashDistance}/64), HSV palette cosine ${Math.round((visualCmp.histogramSimilarity ?? 0) * 100)}%. ${visualCmp.qualityAdjustmentNote}`
          : visualCmp.qualityAdjustmentNote,
    },
    {
      key: 'semantic',
      label: 'Description Similarity',
      baseWeight: BASE_WEIGHTS.semantic,
      score: textCmp.descriptionScore,
      rationale:
        textCmp.distinctiveMatches.length > 0
          ? `Lexical-distributional score ${textCmp.descriptionScore}/100 with distinctive marks: ${textCmp.distinctiveMatches.join(', ')}.`
          : `Lexical-distributional TF-IDF + 3-gram similarity (${textCmp.descriptionScore}/100).`,
    },
    {
      key: 'category',
      label: 'Category Compatibility',
      baseWeight: BASE_WEIGHTS.category,
      score: ctxCmp.categoryScore,
      rationale:
        ctxCmp.categoryScore === 100
          ? `Exact category match (${lostReport.category}).`
          : ctxCmp.categoryScore > 0
            ? `Adjacent category overlap (${lostReport.category} ↔ ${foundReport.category}).`
            : `Category mismatch (${lostReport.category} vs ${foundReport.category}).`,
    },
    {
      key: 'location',
      label: 'Location Relevance',
      baseWeight: BASE_WEIGHTS.location,
      score: ctxCmp.locationScore,
      rationale:
        ctxCmp.walkMinutes !== null
          ? `${ctxCmp.walkMinutes} min campus walk via deterministic Campus Zone Graph.`
          : 'Campus spatial proximity unavailable for one or both zones.',
    },
    {
      key: 'brand',
      label: 'Attributes & Brand',
      baseWeight: BASE_WEIGHTS.brand,
      score: hasAnyAttributeComparison ? textCmp.attributeScore : null,
      rationale: hasAnyAttributeComparison
        ? textCmp.matchingAttributes.concat(textCmp.conflictingAttributes).join('; ') ||
          'Partial attribute match.'
        : 'Brand and distinctive marks unspecified on one or both reports; weight redistributed.',
    },
    {
      key: 'time',
      label: 'Time Relevance',
      baseWeight: BASE_WEIGHTS.time,
      score: ctxCmp.timeScore,
      rationale:
        ctxCmp.deltaMinutes !== null
          ? ctxCmp.deltaMinutes >= 0
            ? `Found ${ctxCmp.deltaMinutes} min after reported loss.`
            : `Found ${Math.abs(ctxCmp.deltaMinutes)} min before reported loss.`
          : 'Event timestamps incomplete.',
    },
  ];

  // Missing-data-aware proportional weight redistribution
  const presentWeightSum = rawSignals
    .filter((s) => s.score !== null)
    .reduce((acc, s) => acc + s.baseWeight, 0);

  const scoreComponents: ScoreComponent[] = rawSignals.map((sig) => {
    const isPresent = sig.score !== null && presentWeightSum > 0;
    const effectiveWeight = isPresent
      ? Number((sig.baseWeight / presentWeightSum).toFixed(3))
      : 0;
    return {
      key: sig.key,
      label: sig.label,
      baseWeight: sig.baseWeight,
      effectiveWeight,
      score: sig.score,
      status: isPresent ? 'present' : 'missing',
      rationale: sig.rationale,
    };
  });

  const baseComposite = scoreComponents.reduce(
    (sum, comp) => sum + (comp.score ?? 0) * comp.effectiveWeight,
    0,
  );

  // Explicit contradiction penalty so conflicting brand/color/time candidates do not rank artificially high
  const majorAttributeConflicts = textCmp.conflictingAttributes.length;
  const chronoInversion = ctxCmp.deltaMinutes !== null && ctxCmp.deltaMinutes < -60;
  const penalty = majorAttributeConflicts * 10 + (chronoInversion ? 14 : 0);
  const rankingScore = Math.max(0, Math.min(100, Math.round(baseComposite - penalty)));

  // Evidence lists
  const supportingSignals: EvidenceSignal[] = [];
  const conflictingSignals: EvidenceSignal[] = [];
  const missingEvidence: string[] = [];

  if (visualCmp.visualScore !== null && visualCmp.visualScore >= 65) {
    supportingSignals.push({
      id: `SIG-VIS-${foundReport.id}`,
      agent: 'VisionDetective',
      polarity: 'supporting',
      label: 'Visual Palette & Framing Alignment',
      detail: `HSV color histogram cosine ${Math.round((visualCmp.histogramSimilarity ?? 0) * 100)}% and dHash Δ=${visualCmp.dhashDistance}/64.`,
      weightImpact: `+${Math.round(visualCmp.visualScore * (scoreComponents[0]?.effectiveWeight ?? 0))} pts`,
    });
  } else if (visualCmp.visualScore === null) {
    missingEvidence.push(visualCmp.qualityAdjustmentNote);
  }

  for (const attr of textCmp.matchingAttributes) {
    supportingSignals.push({
      id: `SIG-ATTR-${supportingSignals.length + 1}`,
      agent: 'SemanticDetective',
      polarity: 'supporting',
      label: 'Attribute Match',
      detail: attr,
      weightImpact: '+attribute',
    });
  }
  for (const conf of textCmp.conflictingAttributes) {
    conflictingSignals.push({
      id: `SIG-CON-${conflictingSignals.length + 1}`,
      agent: 'SemanticDetective',
      polarity: 'conflicting',
      label: 'Attribute Contradiction',
      detail: conf,
      weightImpact: '-10 pts',
    });
  }
  for (const miss of textCmp.missingAttributes) {
    missingEvidence.push(miss);
  }

  for (const ctxSup of ctxCmp.supportingContext) {
    supportingSignals.push({
      id: `SIG-CTX-${supportingSignals.length + 1}`,
      agent: 'ContextDetective',
      polarity: 'supporting',
      label: 'Contextual Compatibility',
      detail: ctxSup,
      weightImpact: '+context',
    });
  }
  for (const ctxConf of ctxCmp.conflictingContext) {
    conflictingSignals.push({
      id: `SIG-CTXC-${conflictingSignals.length + 1}`,
      agent: 'ContextDetective',
      polarity: 'conflicting',
      label: 'Contextual Conflict',
      detail: ctxConf,
      weightImpact: chronoInversion ? '-14 pts' : 'damped',
    });
  }
  for (const ctxMiss of ctxCmp.missingContext) {
    missingEvidence.push(ctxMiss);
  }

  if (lostText.injectionFlags.length > 0 || foundText.injectionFlags.length > 0) {
    conflictingSignals.push({
      id: 'SIG-INJ-GUARD',
      agent: 'SemanticDetective',
      polarity: 'conflicting',
      label: 'Suspicious Directive Text Ignored',
      detail: 'Untrusted description contained instruction-like text; treated strictly as data.',
      weightImpact: '0 pts (isolated)',
    });
  }

  // Confidence band — distinct from raw score, damped by missing/conflicting evidence
  let confidenceLevel: ConfidenceLevel =
    rankingScore >= 72 ? 'high' : rankingScore >= 45 ? 'medium' : 'low';
  if (chronoInversion || !ctxCmp.categoryCompatible) {
    confidenceLevel = 'low';
  } else if (confidenceLevel === 'high' && (conflictingSignals.length >= 2 || missingEvidence.length >= 3)) {
    confidenceLevel = 'medium';
  }

  const topSupportingSummary =
    supportingSignals.slice(0, 3).map((s) => s.detail).join(' ') ||
    'Limited overlapping signals detected.';

  const whyRankedHigh =
    rankingScore >= 60
      ? `Scored ${rankingScore}/100 (${params.processingMode}) based on: ${topSupportingSummary}`
      : `Ranked lower (${rankingScore}/100) due to weak overlap or contradictions: ${
          conflictingSignals.map((c) => c.detail).join('; ') || 'insufficient matching features.'
        }`;

  const needsHumanVerification =
    'Match score measures feature similarity only—it does NOT prove ownership. Claimant must pass blind private-clue verification before any custody release or contact sharing.';

  const recommendedAction =
    confidenceLevel === 'high'
      ? 'Initiate or complete blind ownership verification in Verification Center.'
      : confidenceLevel === 'medium'
        ? 'Review missing/conflicting attributes manually before initiating verification.'
        : 'Hold as low-alignment candidate; prioritize higher-evidence matches first.';

  return {
    rankingScore,
    confidenceLevel,
    scoreComponents,
    matchingAttributes: textCmp.matchingAttributes,
    supportingSignals,
    conflictingSignals,
    missingEvidence,
    whyRankedHigh,
    needsHumanVerification,
    recommendedAction,
  };
}
