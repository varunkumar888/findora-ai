import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type {
  EvidenceGraphData,
  EvidenceGraphEdge,
  EvidenceGraphNode,
  ExplainableCandidateMatch,
  InvestigationStageRecord,
  InvestigationState,
  InvestigationTimelineItem,
  ItemCategory,
  ProcessingMode,
  PublicReportSummary,
  RealInvestigationDetail,
  ReportStatus,
  ScoreComponent,
} from '@findora/shared';
import type { AppConfig } from '../config.js';
import { CAMPUS_ZONE_GRAPH } from './contextAnalyzer.js';
import {
  extractTextFeatures,
  type ExtractedTextFeatures,
} from './descriptionAnalyzer.js';
import {
  extractVisualFeatures,
  type ExtractedVisualFeatures,
} from './visualAnalyzer.js';
import { InvestigationOrchestrator } from '../orchestration/orchestrator.js';

const ZONE_NAMES = new Map(CAMPUS_ZONE_GRAPH.map((z) => [z.id, z.name]));

export interface DbReportRow {
  id: string;
  reporter_id: string;
  report_type: 'lost' | 'found';
  title: string;
  category: ItemCategory;
  description: string;
  color: string;
  brand: string | null;
  model: string | null;
  distinguishing_features_json: string;
  event_at: string;
  campus_zone_id: string;
  location_detail_redacted: string;
  custody_status: string | null;
  handover_preference: string | null;
  status: ReportStatus;
  is_demo: number;
  created_at: string;
}

function resolveDemoPublicEvidencePath(storageKey: string): string | null {
  if (!storageKey.startsWith('demo:')) return null;
  const filename = storageKey.slice('demo:'.length);
  const candidates = [
    path.resolve(process.cwd(), 'apps/web/public/demo-evidence', filename),
    path.resolve(process.cwd(), '../web/public/demo-evidence', filename),
    path.resolve(process.cwd(), '../../apps/web/public/demo-evidence', filename),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

export function hydratePublicReport(db: DatabaseSync, row: DbReportRow): PublicReportSummary {
  const images = db
    .prepare(
      `SELECT ri.id, ri.storage_key, ri.mime_type, rvf.dominant_colors_json, rvf.quality_score, rvf.dhash_hex
       FROM report_images ri
       LEFT JOIN report_visual_features rvf ON rvf.image_id = ri.id
       WHERE ri.report_id = ? AND ri.is_private_evidence = 0
       ORDER BY ri.created_at ASC`,
    )
    .all(row.id) as Array<{
    id: string;
    storage_key: string;
    mime_type: string;
    dominant_colors_json: string | null;
    quality_score: number | null;
    dhash_hex: string | null;
  }>;

  const clueRow = db
    .prepare('SELECT id FROM private_item_clues WHERE report_id = ?')
    .get(row.id);

  return {
    id: row.id,
    reportType: row.report_type,
    title: row.title,
    category: row.category,
    description: row.description,
    color: row.color,
    brand: row.brand,
    model: row.model,
    distinguishingFeatures: JSON.parse(row.distinguishing_features_json) as string[],
    eventAt: row.event_at,
    campusZoneId: row.campus_zone_id,
    campusZoneName: ZONE_NAMES.get(row.campus_zone_id) ?? row.campus_zone_id,
    locationRedacted: row.location_detail_redacted,
    custodyStatus: row.custody_status ?? undefined,
    handoverPreference: row.handover_preference ?? undefined,
    status: row.status,
    images: images.map((img) => ({
      id: img.id,
      url: img.storage_key.startsWith('demo:')
        ? `/demo-evidence/${img.storage_key.slice('demo:'.length)}`
        : `/api/images/${img.id}`,
      alt: `Photo for ${row.title}`,
      dominantColors: img.dominant_colors_json
        ? (JSON.parse(img.dominant_colors_json) as string[])
        : [],
      qualityScore: img.quality_score ?? 0,
      phash: img.dhash_hex ?? '',
    })),
    hasPrivateClues: Boolean(clueRow),
    isDemo: row.is_demo === 1,
    createdAt: row.created_at,
  };
}

export async function ensureVisualFeaturesForReport(
  db: DatabaseSync,
  config: AppConfig,
  reportId: string,
): Promise<ExtractedVisualFeatures | null> {
  const img = db
    .prepare(
      `SELECT id, storage_key, mime_type
       FROM report_images
       WHERE report_id = ? AND is_private_evidence = 0
       ORDER BY created_at ASC
       LIMIT 1`,
    )
    .get(reportId) as
    | { id: string; storage_key: string; mime_type: string }
    | undefined;

  if (!img) return null;

  const cached = db
    .prepare('SELECT * FROM report_visual_features WHERE image_id = ?')
    .get(img.id) as
    | {
        dhash_hex: string;
        hsv_histogram_json: string;
        dominant_colors_json: string;
        edge_density: number;
        brightness_mean: number;
        quality_score: number;
        notes: string;
      }
    | undefined;

  if (cached) {
    return {
      supported: cached.quality_score > 0,
      dhashHex: cached.dhash_hex,
      hsvHistogram: JSON.parse(cached.hsv_histogram_json) as number[],
      dominantColors: JSON.parse(cached.dominant_colors_json) as string[],
      edgeDensity: cached.edge_density,
      brightnessMean: cached.brightness_mean,
      qualityScore: cached.quality_score,
      notes: cached.notes,
    };
  }

  const filePath = img.storage_key.startsWith('demo:')
    ? resolveDemoPublicEvidencePath(img.storage_key)
    : path.resolve(config.uploadStorageDir, img.storage_key);

  if (!filePath || !fs.existsSync(filePath)) return null;

  const buffer = fs.readFileSync(filePath);
  const extracted = await extractVisualFeatures(buffer, img.mime_type);

  db.prepare(
    `INSERT OR REPLACE INTO report_visual_features (
      id, report_id, image_id, dhash_hex, hsv_histogram_json, dominant_colors_json,
      edge_density, brightness_mean, quality_score, analyzer_mode, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'deterministic-local', ?)`,
  ).run(
    `VF-${crypto.randomUUID().slice(0, 8)}`,
    reportId,
    img.id,
    extracted.dhashHex,
    JSON.stringify(extracted.hsvHistogram),
    JSON.stringify(extracted.dominantColors),
    extracted.edgeDensity,
    extracted.brightnessMean,
    extracted.qualityScore,
    extracted.notes,
  );

  return extracted;
}

export function ensureTextFeaturesForReport(
  db: DatabaseSync,
  row: DbReportRow,
): ExtractedTextFeatures {
  const cached = db
    .prepare('SELECT * FROM report_text_features WHERE report_id = ?')
    .get(row.id) as
    | {
        sanitized_text: string;
        extracted_attributes_json: string;
        distinctive_tokens_json: string;
        tfidf_vector_json: string;
        injection_flags_json: string;
      }
    | undefined;

  if (cached) {
    return {
      sanitizedText: cached.sanitized_text,
      extractedAttributes: JSON.parse(
        cached.extracted_attributes_json,
      ) as ExtractedTextFeatures['extractedAttributes'],
      distinctiveTokens: JSON.parse(cached.distinctive_tokens_json) as string[],
      tfidfVector: JSON.parse(cached.tfidf_vector_json) as Record<string, number>,
      injectionFlags: JSON.parse(cached.injection_flags_json) as string[],
    };
  }

  const features = extractTextFeatures({
    title: row.title,
    description: row.description,
    color: row.color,
    brand: row.brand,
    model: row.model,
    distinguishingFeatures: JSON.parse(row.distinguishing_features_json) as string[],
  });

  db.prepare(
    `INSERT OR REPLACE INTO report_text_features (
      report_id, sanitized_text, extracted_attributes_json, distinctive_tokens_json,
      tfidf_vector_json, injection_flags_json, analyzer_mode
    ) VALUES (?, ?, ?, ?, ?, ?, 'deterministic-local')`,
  ).run(
    row.id,
    features.sanitizedText,
    JSON.stringify(features.extractedAttributes),
    JSON.stringify(features.distinctiveTokens),
    JSON.stringify(features.tfidfVector),
    JSON.stringify(features.injectionFlags),
  );

  return features;
}

export async function runInvestigationPipeline(
  db: DatabaseSync,
  config: AppConfig,
  subjectReportId: string,
): Promise<{ investigationId: string; candidateCount: number }> {
  const orchestrator = new InvestigationOrchestrator(db, config);
  const res = await orchestrator.startInvestigation({
    reportId: subjectReportId,
    awaitCompletion: true,
  });
  const detail = getInvestigationDetail(db, res.investigationId);
  return {
    investigationId: res.investigationId,
    candidateCount: detail?.candidateMatches.length ?? 0,
  };
}

export function listCandidateMatches(
  db: DatabaseSync,
  filters?: { confidence?: string; q?: string; includeDemo?: boolean },
): ExplainableCandidateMatch[] {
  const rows = db
    .prepare(
      `SELECT cm.*, vs.status AS verification_status
       FROM candidate_matches cm
       JOIN reports lr ON lr.id = cm.lost_report_id AND lr.deleted_at IS NULL
       JOIN reports fr ON fr.id = cm.found_report_id AND fr.deleted_at IS NULL
       LEFT JOIN verification_sessions vs
         ON vs.lost_report_id = cm.lost_report_id AND vs.found_report_id = cm.found_report_id
       ORDER BY cm.ranking_score DESC, cm.updated_at DESC`,
    )
    .all() as Array<{
    id: string;
    investigation_id: string;
    lost_report_id: string;
    found_report_id: string;
    ranking_score: number;
    confidence_level: 'low' | 'medium' | 'high';
    score_components_json: string;
    matching_attributes_json: string;
    supporting_signals_json: string;
    conflicting_signals_json: string;
    missing_evidence_json: string;
    why_ranked_high: string;
    needs_human_verification: string;
    recommended_action: string;
    verification_status: string | null;
    is_demo: number;
    updated_at: string;
  }>;

  const qLower = (filters?.q ?? '').trim().toLowerCase();

  return rows
    .filter((r) => (filters?.includeDemo === false ? r.is_demo === 0 : true))
    .filter((r) =>
      filters?.confidence && filters.confidence !== 'all'
        ? r.confidence_level === filters.confidence
        : true,
    )
    .map((r) => {
      const lostRow = db
        .prepare('SELECT * FROM reports WHERE id = ?')
        .get(r.lost_report_id) as unknown as DbReportRow;
      const foundRow = db
        .prepare('SELECT * FROM reports WHERE id = ?')
        .get(r.found_report_id) as unknown as DbReportRow;
      const invRow = db
        .prepare('SELECT processing_mode FROM investigation_runs WHERE id = ?')
        .get(r.investigation_id) as { processing_mode: ProcessingMode } | undefined;

      return {
        id: r.id,
        investigationId: r.investigation_id,
        lostReport: hydratePublicReport(db, lostRow),
        foundReport: hydratePublicReport(db, foundRow),
        rankingScore: Math.round(r.ranking_score),
        confidenceLevel: r.confidence_level,
        scoreComponents: JSON.parse(r.score_components_json) as ScoreComponent[],
        matchingAttributes: JSON.parse(r.matching_attributes_json) as string[],
        supportingSignals: JSON.parse(
          r.supporting_signals_json,
        ) as ExplainableCandidateMatch['supportingSignals'],
        conflictingSignals: JSON.parse(
          r.conflicting_signals_json,
        ) as ExplainableCandidateMatch['conflictingSignals'],
        missingEvidence: JSON.parse(r.missing_evidence_json) as string[],
        whyRankedHigh: r.why_ranked_high,
        needsHumanVerification: r.needs_human_verification,
        recommendedAction: r.recommended_action,
        verificationStatus: (r.verification_status ??
          'not_started') as ExplainableCandidateMatch['verificationStatus'],
        processingMode: invRow?.processing_mode ?? 'deterministic-local',
        isDemo: r.is_demo === 1,
        updatedAt: r.updated_at,
      };
    })
    .filter((m) => {
      if (!qLower) return true;
      return (
        m.id.toLowerCase().includes(qLower) ||
        m.lostReport.title.toLowerCase().includes(qLower) ||
        m.foundReport.title.toLowerCase().includes(qLower) ||
        m.lostReport.campusZoneName.toLowerCase().includes(qLower) ||
        m.foundReport.campusZoneName.toLowerCase().includes(qLower)
      );
    });
}

export function buildEvidenceGraph(
  subject: PublicReportSummary,
  candidates: ExplainableCandidateMatch[],
): EvidenceGraphData {
  const nodes: EvidenceGraphNode[] = [];
  const edges: EvidenceGraphEdge[] = [];
  const seenNodes = new Set<string>();

  const addNode = (node: EvidenceGraphNode) => {
    if (seenNodes.has(node.id)) return;
    seenNodes.add(node.id);
    nodes.push(node);
  };

  const subjectNodeId = `REP-${subject.id}`;
  addNode({
    id: subjectNodeId,
    kind: subject.reportType === 'lost' ? 'lost_report' : 'found_report',
    label: subject.title,
    sublabel: `${subject.reportType.toUpperCase()} · ${subject.campusZoneName}`,
    polarity: 'neutral',
  });

  for (const match of candidates.slice(0, 3)) {
    const other = subject.reportType === 'lost' ? match.foundReport : match.lostReport;
    const otherNodeId = `REP-${other.id}`;
    addNode({
      id: otherNodeId,
      kind: other.reportType === 'lost' ? 'lost_report' : 'found_report',
      label: other.title,
      sublabel: `${other.reportType.toUpperCase()} · ${other.campusZoneName}`,
      polarity: match.confidenceLevel === 'high' ? 'supporting' : 'neutral',
    });

    const matchNodeId = `MAT-${match.id}`;
    addNode({
      id: matchNodeId,
      kind: 'match',
      label: `Match ${match.rankingScore}/100`,
      sublabel: `${match.confidenceLevel.toUpperCase()} ALIGNMENT`,
      polarity:
        match.confidenceLevel === 'high'
          ? 'supporting'
          : match.confidenceLevel === 'low'
            ? 'conflicting'
            : 'neutral',
    });

    edges.push({
      id: `E-${subjectNodeId}-${matchNodeId}`,
      source: subjectNodeId,
      target: matchNodeId,
      label: 'subject',
      polarity: 'neutral',
    });
    edges.push({
      id: `E-${matchNodeId}-${otherNodeId}`,
      source: matchNodeId,
      target: otherNodeId,
      label: `${match.rankingScore} pts`,
      polarity: match.confidenceLevel === 'high' ? 'supporting' : 'neutral',
    });

    for (const attr of match.matchingAttributes.slice(0, 2)) {
      const attrId = `ATTR-${attr.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`;
      addNode({
        id: attrId,
        kind: 'attribute',
        label: attr,
        polarity: 'supporting',
      });
      edges.push({
        id: `E-${match.id}-${attrId}`,
        source: attrId,
        target: matchNodeId,
        label: 'supports',
        polarity: 'supporting',
      });
    }

    for (const conf of match.conflictingSignals.slice(0, 1)) {
      const confId = `CONF-${match.id}-${conf.id}`;
      addNode({
        id: confId,
        kind: 'context',
        label: conf.label,
        sublabel: conf.detail,
        polarity: 'conflicting',
      });
      edges.push({
        id: `E-${confId}-${matchNodeId}`,
        source: confId,
        target: matchNodeId,
        label: 'conflicts',
        polarity: 'conflicting',
      });
    }

    const verNodeId = `VER-${match.id}`;
    addNode({
      id: verNodeId,
      kind: 'verification',
      label: `Verification: ${match.verificationStatus.replace('_', ' ')}`,
      sublabel: 'Human Ownership Gate',
      polarity: match.verificationStatus === 'verified' ? 'supporting' : 'neutral',
    });
    edges.push({
      id: `E-${matchNodeId}-${verNodeId}`,
      source: matchNodeId,
      target: verNodeId,
      label: 'gated by',
      polarity: 'neutral',
    });
  }

  return { nodes, edges };
}

interface InvRunRow {
  id: string;
  subject_report_id: string;
  subject_title: string;
  subject_type: 'lost' | 'found';
  subject_is_demo: number;
  subject_event_at: string;
  reporter_id: string;
  idempotency_key: string | null;
  state: InvestigationState;
  current_stage: string;
  processing_mode: ProcessingMode;
  retry_count: number;
  max_retries: number;
  cancel_requested: number;
  error_code: string | null;
  error_message: string | null;
  warnings_json: string;
  total_duration_ms: number;
  summary: string;
  unresolved_questions_json: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

function hydrateInvestigation(
  db: DatabaseSync,
  run: InvRunRow,
  allMatches: ExplainableCandidateMatch[],
): RealInvestigationDetail {
  const subjectRow = db
    .prepare('SELECT * FROM reports WHERE id = ?')
    .get(run.subject_report_id) as unknown as DbReportRow;
  const subjectPublic = hydratePublicReport(db, subjectRow);

  const stageRows = db
    .prepare(
      `SELECT * FROM investigation_stages
       WHERE investigation_id = ?
       ORDER BY stage_order ASC`,
    )
    .all(run.id) as Array<{
    id: string;
    stage_order: number;
    stage_key: InvestigationStageRecord['stageKey'];
    stage_name: string;
    status: InvestigationStageRecord['status'];
    processing_mode: ProcessingMode;
    attempt_number: number;
    duration_ms: number;
    summary: string;
    output_json: string;
    error_code: string | null;
    error_message: string | null;
    started_at: string | null;
    completed_at: string | null;
  }>;

  const retryRows = db
    .prepare(
      `SELECT id, stage_key, attempt_number, delay_ms, error_code, error_message, created_at
       FROM investigation_retry_attempts
       WHERE investigation_id = ?
       ORDER BY created_at ASC`,
    )
    .all(run.id) as Array<{
    id: string;
    stage_key: string;
    attempt_number: number;
    delay_ms: number;
    error_code: string;
    error_message: string;
    created_at: string;
  }>;

  const candidateMatches = allMatches.filter(
    (m) => m.lostReport.id === run.subject_report_id || m.foundReport.id === run.subject_report_id,
  );

  const timeline: InvestigationTimelineItem[] = [
    {
      id: `TL-EVT-${run.id}`,
      timestamp: run.subject_event_at,
      actor: 'Campus Event',
      title: `Item Reported ${run.subject_type === 'lost' ? 'Lost' : 'Found'}`,
      detail: `${subjectPublic.title} at ${subjectPublic.campusZoneName}`,
      kind: 'intake',
    },
    {
      id: `TL-RUN-${run.id}`,
      timestamp: run.created_at,
      actor: `Orchestrator (${run.processing_mode})`,
      title: `State: ${run.state.replace(/_/g, ' ')} (${run.total_duration_ms}ms)`,
      detail: run.summary,
      kind: 'analysis',
    },
  ];

  for (const m of candidateMatches.slice(0, 2)) {
    timeline.push({
      id: `TL-MAT-${m.id}`,
      timestamp: m.updatedAt,
      actor: 'MatchIntelligence',
      title: `Candidate ${m.foundReport.id} Ranked ${m.rankingScore}/100`,
      detail: m.whyRankedHigh,
      kind: 'match',
    });
  }

  return {
    id: run.id,
    subjectReportId: run.subject_report_id,
    subjectTitle: run.subject_title,
    subjectType: run.subject_type,
    state: run.state,
    status: run.state,
    currentStage: run.current_stage,
    idempotencyKey: run.idempotency_key,
    processingMode: run.processing_mode,
    retryCount: run.retry_count,
    maxRetries: run.max_retries,
    cancelRequested: run.cancel_requested === 1,
    warnings: JSON.parse(run.warnings_json) as string[],
    errorCode: run.error_code,
    errorMessage: run.error_message,
    totalDurationMs: run.total_duration_ms,
    summary: run.summary,
    unresolvedQuestions: JSON.parse(run.unresolved_questions_json) as string[],
    stages: stageRows.map((s) => ({
      id: s.id,
      stageOrder: s.stage_order,
      stageKey: s.stage_key,
      stageName: s.stage_name,
      status: s.status,
      processingMode: s.processing_mode,
      attemptNumber: s.attempt_number ?? 1,
      durationMs: s.duration_ms,
      summary: s.summary,
      output: JSON.parse(s.output_json) as Record<string, unknown>,
      errorCode: s.error_code ?? undefined,
      errorMessage: s.error_message ?? undefined,
      startedAt: s.started_at,
      completedAt: s.completed_at,
    })),
    retryHistory: retryRows.map((rt) => ({
      id: rt.id,
      stageKey: rt.stage_key,
      attemptNumber: rt.attempt_number,
      delayMs: rt.delay_ms,
      errorCode: rt.error_code,
      errorMessage: rt.error_message,
      createdAt: rt.created_at,
    })),
    candidateMatches,
    evidenceGraph: buildEvidenceGraph(subjectPublic, candidateMatches),
    timeline,
    isDemo: run.subject_is_demo === 1,
    createdAt: run.created_at,
    startedAt: run.started_at,
    completedAt: run.completed_at,
  };
}

export function getInvestigationDetail(
  db: DatabaseSync,
  investigationId: string,
): (RealInvestigationDetail & { reporterId: string }) | null {
  const run = db
    .prepare(
      `SELECT ir.*, r.title AS subject_title, r.report_type AS subject_type,
              r.is_demo AS subject_is_demo, r.event_at AS subject_event_at, r.reporter_id
       FROM investigation_runs ir
       JOIN reports r ON r.id = ir.subject_report_id AND r.deleted_at IS NULL
       WHERE ir.id = ?`,
    )
    .get(investigationId) as InvRunRow | undefined;

  if (!run) return null;
  const allMatches = listCandidateMatches(db, { includeDemo: true });
  return {
    ...hydrateInvestigation(db, run, allMatches),
    reporterId: run.reporter_id,
  };
}

export function listInvestigations(
  db: DatabaseSync,
  viewer?: { id: string; role: 'student' | 'moderator' },
): RealInvestigationDetail[] {
  const isMod = viewer?.role === 'moderator';
  const viewerId = viewer?.id ?? '';

  const runs = db
    .prepare(
      `SELECT ir.*, r.title AS subject_title, r.report_type AS subject_type,
              r.is_demo AS subject_is_demo, r.event_at AS subject_event_at, r.reporter_id
       FROM investigation_runs ir
       JOIN reports r ON r.id = ir.subject_report_id AND r.deleted_at IS NULL
       WHERE r.is_demo = 1 OR ? = 1 OR r.reporter_id = ?
       ORDER BY ir.created_at DESC, ir.rowid DESC`,
    )
    .all(isMod ? 1 : 0, viewerId) as unknown as InvRunRow[];

  const allMatches = listCandidateMatches(db, { includeDemo: true });
  return runs.map((run) => hydrateInvestigation(db, run, allMatches));
}
