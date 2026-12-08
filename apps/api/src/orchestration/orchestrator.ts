import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  InvestigationState,
  OrchestrationStageKey,
  ProcessingMode,
} from '@findora/shared';
import type { AppConfig } from '../config.js';
import { optionalGeminiDescriptionEnrichment, type AiEnhancementOptions } from '../ai/aiProvider.js';
import { compareContextSignals } from '../ai/contextAnalyzer.js';
import { type ExtractedTextFeatures } from '../ai/descriptionAnalyzer.js';
import { scoreCandidatePair, type ScoredCandidateOutput } from '../ai/matchEngine.js';
import { type ExtractedVisualFeatures } from '../ai/visualAnalyzer.js';
import {
  ensureTextFeaturesForReport,
  ensureVisualFeaturesForReport,
  type DbReportRow,
} from '../ai/investigationService.js';
import { defaultLogger, type StructuredLogger } from '../logging/logger.js';
import { createNotification } from '../services/notificationService.js';
import {
  TERMINAL_STATES,
  assertValidStateTransition,
} from './stateMachine.js';

export class OrchestrationError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = 'OrchestrationError';
    this.code = code;
    this.retryable = retryable;
  }
}

export class PermanentOrchestrationError extends OrchestrationError {
  constructor(code: string, message: string) {
    super(code, message, false);
    this.name = 'PermanentOrchestrationError';
  }
}

export class TransientOrchestrationError extends OrchestrationError {
  constructor(code: string, message: string) {
    super(code, message, true);
    this.name = 'TransientOrchestrationError';
  }
}

export interface StageDefinition {
  order: number;
  key: OrchestrationStageKey;
  name: string;
}

export const ORCHESTRATION_STAGES: StageDefinition[] = [
  { order: 1, key: 'request_received', name: 'Request Received' },
  { order: 2, key: 'input_validation', name: 'Input Validation' },
  { order: 3, key: 'visual_analysis', name: 'Visual Analysis' },
  { order: 4, key: 'description_analysis', name: 'Description Analysis' },
  { order: 5, key: 'context_analysis', name: 'Context Analysis' },
  { order: 6, key: 'candidate_retrieval', name: 'Candidate Retrieval' },
  { order: 7, key: 'match_ranking', name: 'Match Ranking' },
  { order: 8, key: 'evidence_assembly', name: 'Evidence Assembly' },
  { order: 9, key: 'result_persistence', name: 'Result Persistence' },
  { order: 10, key: 'investigation_completion', name: 'Investigation Completion' },
];

export type StageHook = (ctx: {
  investigationId: string;
  subjectReportId: string;
  stageKey: OrchestrationStageKey;
  attempt: number;
  signal: AbortSignal;
}) => Promise<void>;

export interface OrchestratorOptions {
  maxConcurrent?: number;
  stageTimeoutMs?: number;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  logger?: StructuredLogger;
  aiOptions?: AiEnhancementOptions;
  beforeStageHook?: StageHook;
}

interface StageRunOutput {
  status: 'completed' | 'skipped' | 'warning';
  mode?: ProcessingMode;
  summary: string;
  output: Record<string, unknown>;
  warning?: string;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new OrchestrationError('CANCELLED', 'Cancelled', false));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new OrchestrationError('CANCELLED', 'Cancelled', false));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class InvestigationOrchestrator {
  private readonly db: DatabaseSync;
  private readonly config: AppConfig;
  private readonly maxConcurrent: number;
  private readonly stageTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly logger: StructuredLogger;
  private readonly aiOptions?: AiEnhancementOptions;
  private readonly beforeStageHook?: StageHook;

  private activeCount = 0;
  private readonly waiters: Array<() => void> = [];
  private readonly runningControllers = new Map<string, AbortController>();
  private readonly activePromises = new Map<string, Promise<void>>();

  constructor(db: DatabaseSync, config: AppConfig, options: OrchestratorOptions = {}) {
    this.db = db;
    this.config = config;
    this.maxConcurrent = Math.max(1, options.maxConcurrent ?? 3);
    this.stageTimeoutMs = Math.max(25, options.stageTimeoutMs ?? 8000);
    this.maxRetries = Math.max(0, options.maxRetries ?? 2);
    this.baseRetryDelayMs = Math.max(5, options.baseRetryDelayMs ?? 40);
    this.maxRetryDelayMs = Math.max(this.baseRetryDelayMs, options.maxRetryDelayMs ?? 1000);
    this.logger = options.logger ?? defaultLogger;
    this.aiOptions = options.aiOptions;
    this.beforeStageHook = options.beforeStageHook;
  }

  private async acquireSlot(signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      throw new OrchestrationError('CANCELLED', 'Investigation cancelled while queued.', false);
    }
    if (this.activeCount < this.maxConcurrent) {
      this.activeCount += 1;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const onWake = () => {
        signal.removeEventListener('abort', onAbort);
        this.activeCount += 1;
        resolve();
      };
      const onAbort = () => {
        const idx = this.waiters.indexOf(onWake);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new OrchestrationError('CANCELLED', 'Investigation cancelled while queued.', false));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(onWake);
    });
  }

  private releaseSlot(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    const next = this.waiters.shift();
    if (next) next();
  }

  private getInvestigationState(id: string): InvestigationState {
    const row = this.db
      .prepare('SELECT state FROM investigation_runs WHERE id = ?')
      .get(id) as { state: InvestigationState } | undefined;
    if (!row) throw new PermanentOrchestrationError('NOT_FOUND', `Investigation ${id} not found.`);
    return row.state;
  }

  private transitionState(
    investigationId: string,
    to: InvestigationState,
    extra?: {
      currentStage?: OrchestrationStageKey;
      errorCode?: string | null;
      errorMessage?: string | null;
      summary?: string;
      processingMode?: ProcessingMode;
      warnings?: string[];
      unresolvedQuestions?: string[];
      resultMatchIds?: string[];
      totalDurationMs?: number;
      startedAt?: string;
      completedAt?: string;
    },
  ): void {
    const current = this.getInvestigationState(investigationId);
    if (current === to) return;
    assertValidStateTransition(current, to);

    const sets = ['state = ?', "updated_at = datetime('now')"];
    const params: Array<string | number | null> = [to];

    if (extra?.currentStage) {
      sets.push('current_stage = ?');
      params.push(extra.currentStage);
    }
    if (extra?.errorCode !== undefined) {
      sets.push('error_code = ?');
      params.push(extra.errorCode);
    }
    if (extra?.errorMessage !== undefined) {
      sets.push('error_message = ?');
      params.push(extra.errorMessage);
    }
    if (extra?.summary !== undefined) {
      sets.push('summary = ?');
      params.push(extra.summary);
    }
    if (extra?.processingMode !== undefined) {
      sets.push('processing_mode = ?');
      params.push(extra.processingMode);
    }
    if (extra?.warnings !== undefined) {
      sets.push('warnings_json = ?');
      params.push(JSON.stringify(extra.warnings));
    }
    if (extra?.unresolvedQuestions !== undefined) {
      sets.push('unresolved_questions_json = ?');
      params.push(JSON.stringify(extra.unresolvedQuestions));
    }
    if (extra?.resultMatchIds !== undefined) {
      sets.push('result_match_ids_json = ?');
      params.push(JSON.stringify(extra.resultMatchIds));
    }
    if (extra?.totalDurationMs !== undefined) {
      sets.push('total_duration_ms = ?');
      params.push(extra.totalDurationMs);
    }
    if (extra?.startedAt !== undefined) {
      sets.push('started_at = COALESCE(started_at, ?)');
      params.push(extra.startedAt);
    }
    if (extra?.completedAt !== undefined) {
      sets.push('completed_at = ?');
      params.push(extra.completedAt);
    }

    params.push(investigationId);
    this.db.prepare(`UPDATE investigation_runs SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  }

  private ensureStageRows(investigationId: string): void {
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO investigation_stages (
        id, investigation_id, stage_order, stage_key, stage_name, status
      ) VALUES (?, ?, ?, ?, ?, 'pending')`,
    );
    for (const st of ORCHESTRATION_STAGES) {
      insert.run(`STG-${crypto.randomUUID().slice(0, 8)}`, investigationId, st.order, st.key, st.name);
    }
  }

  async startInvestigation(params: {
    reportId: string;
    createdById?: string | null;
    idempotencyKey?: string;
    force?: boolean;
    awaitCompletion?: boolean;
  }): Promise<{ investigationId: string; deduplicated: boolean; state: InvestigationState }> {
    const report = this.db
      .prepare('SELECT id, report_type, title FROM reports WHERE id = ? AND deleted_at IS NULL')
      .get(params.reportId) as
      | { id: string; report_type: 'lost' | 'found'; title: string }
      | undefined;

    if (!report) {
      throw new PermanentOrchestrationError('REPORT_NOT_FOUND', `Report ${params.reportId} not found.`);
    }

    if (params.idempotencyKey && !params.force) {
      const existing = this.db
        .prepare('SELECT id, state FROM investigation_runs WHERE idempotency_key = ?')
        .get(params.idempotencyKey) as { id: string; state: InvestigationState } | undefined;
      if (existing) {
        this.logger.info('INVESTIGATION_IDEMPOTENT_HIT', {
          investigationId: existing.id,
          metadata: { state: existing.state },
        });
        return { investigationId: existing.id, deduplicated: true, state: existing.state };
      }
    }

    const investigationId = `INV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const idemKey = params.idempotencyKey ?? `auto:${report.id}:${crypto.randomUUID().slice(0, 8)}`;

    this.db.exec('BEGIN;');
    try {
      this.db
        .prepare(
          `INSERT INTO investigation_runs (
            id, subject_report_id, lost_report_id, found_report_id, idempotency_key,
            state, current_stage, processing_mode, max_retries, created_by_id, summary
          ) VALUES (?, ?, ?, ?, ?, 'queued', 'request_received', 'deterministic-local', ?, ?, ?)`,
        )
        .run(
          investigationId,
          report.id,
          report.report_type === 'lost' ? report.id : null,
          report.report_type === 'found' ? report.id : null,
          idemKey,
          this.maxRetries,
          params.createdById ?? null,
          `Queued investigation for "${report.title}".`,
        );

      this.ensureStageRows(investigationId);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    this.logger.info('INVESTIGATION_CREATED', {
      investigationId,
      stageKey: 'request_received',
      metadata: { reportId: report.id },
    });

    const runPromise = this.executeInvestigation(investigationId);
    this.activePromises.set(investigationId, runPromise);
    void runPromise.finally(() => {
      this.activePromises.delete(investigationId);
    });

    if (params.awaitCompletion !== false) {
      await runPromise;
    }

    return {
      investigationId,
      deduplicated: false,
      state: this.getInvestigationState(investigationId),
    };
  }

  async retryInvestigation(
    investigationId: string,
    awaitCompletion = true,
  ): Promise<{ investigationId: string; state: InvestigationState }> {
    const row = this.db
      .prepare('SELECT id, state, retry_count, max_retries FROM investigation_runs WHERE id = ?')
      .get(investigationId) as
      | { id: string; state: InvestigationState; retry_count: number; max_retries: number }
      | undefined;

    if (!row) {
      throw new PermanentOrchestrationError('NOT_FOUND', 'Investigation not found.');
    }
    if (row.state !== 'failed') {
      throw new PermanentOrchestrationError(
        'NOT_RETRYABLE_STATE',
        `Only failed investigations can be retried (current state: ${row.state}).`,
      );
    }

    // Transition failed -> queued explicitly via state machine
    this.transitionState(investigationId, 'queued', {
      errorCode: null,
      errorMessage: null,
    });
    this.db
      .prepare('UPDATE investigation_runs SET cancel_requested = 0 WHERE id = ?')
      .run(investigationId);

    this.logger.info('INVESTIGATION_MANUAL_RETRY', {
      investigationId,
      metadata: { previousRetries: row.retry_count },
    });

    const runPromise = this.executeInvestigation(investigationId);
    this.activePromises.set(investigationId, runPromise);
    void runPromise.finally(() => {
      this.activePromises.delete(investigationId);
    });

    if (awaitCompletion) {
      await runPromise;
    }
    return { investigationId, state: this.getInvestigationState(investigationId) };
  }

  cancelInvestigation(investigationId: string): {
    investigationId: string;
    state: InvestigationState;
  } {
    const row = this.db
      .prepare('SELECT id, state, current_stage FROM investigation_runs WHERE id = ?')
      .get(investigationId) as
      | { id: string; state: InvestigationState; current_stage: string }
      | undefined;

    if (!row) {
      throw new PermanentOrchestrationError('NOT_FOUND', 'Investigation not found.');
    }
    if (TERMINAL_STATES.has(row.state)) {
      throw new PermanentOrchestrationError(
        'ALREADY_TERMINAL',
        `Cannot cancel investigation in terminal state: ${row.state}.`,
      );
    }

    this.db
      .prepare("UPDATE investigation_runs SET cancel_requested = 1, updated_at = datetime('now') WHERE id = ?")
      .run(investigationId);

    const ctrl = this.runningControllers.get(investigationId);
    if (ctrl) {
      ctrl.abort();
    }

    const latestState = this.getInvestigationState(investigationId);
    if (!TERMINAL_STATES.has(latestState)) {
      this.transitionState(investigationId, 'cancelled', {
        summary: 'Investigation cancelled cleanly; completed stage results preserved.',
        completedAt: new Date().toISOString(),
      });
      this.db
        .prepare(
          "UPDATE investigation_stages SET status = 'cancelled' WHERE investigation_id = ? AND status IN ('pending', 'running')",
        )
        .run(investigationId);
    }

    this.logger.warn('INVESTIGATION_CANCELLED', {
      investigationId,
      stageKey: row.current_stage,
    });

    return { investigationId, state: this.getInvestigationState(investigationId) };
  }

  async recoverInterruptedInvestigations(): Promise<{ recoveredIds: string[]; failedIds: string[] }> {
    const stuck = this.db
      .prepare(
        `SELECT id, state, current_stage
         FROM investigation_runs
         WHERE state IN ('queued', 'validating', 'analyzing', 'retrieving_candidates', 'ranking', 'assembling_evidence')`,
      )
      .all() as Array<{ id: string; state: InvestigationState; current_stage: string }>;

    const recoveredIds: string[] = [];
    const failedIds: string[] = [];

    for (const item of stuck) {
      this.logger.warn('INVESTIGATION_RECOVERY_DETECTED', {
        investigationId: item.id,
        stageKey: item.current_stage,
        metadata: { interruptedState: item.state },
      });

      // Mark any mid-flight 'running' stage as pending so it safely resumes
      this.db
        .prepare(
          `UPDATE investigation_stages
           SET status = 'pending', error_code = 'INTERRUPTED_BY_RESTART', error_message = 'Stage interrupted by server restart; queued for recovery.'
           WHERE investigation_id = ? AND status = 'running'`,
        )
        .run(item.id);

      // Force state back to failed -> queued if it was mid-flight so state machine remains valid, then resume
      if (item.state !== 'queued') {
        this.transitionState(item.id, 'failed', {
          errorCode: 'INTERRUPTED_BY_RESTART',
          errorMessage: 'Interrupted by server restart; recovering.',
        });
        this.transitionState(item.id, 'queued', {
          errorCode: null,
          errorMessage: null,
        });
      }

      await this.executeInvestigation(item.id);
      const finalState = this.getInvestigationState(item.id);
      if (finalState === 'failed') failedIds.push(item.id);
      else recoveredIds.push(item.id);
    }

    return { recoveredIds, failedIds };
  }

  private isCancelled(investigationId: string, signal: AbortSignal): boolean {
    if (signal.aborted) return true;
    const row = this.db
      .prepare('SELECT cancel_requested FROM investigation_runs WHERE id = ?')
      .get(investigationId) as { cancel_requested: number } | undefined;
    return row?.cancel_requested === 1;
  }

  private async runStageWithReliability(
    investigationId: string,
    subjectReportId: string,
    stage: StageDefinition,
    signal: AbortSignal,
    fn: (attempt: number, stageSignal: AbortSignal) => Promise<StageRunOutput>,
  ): Promise<StageRunOutput> {
    const existingStage = this.db
      .prepare(
        `SELECT status, processing_mode, summary, output_json
         FROM investigation_stages
         WHERE investigation_id = ? AND stage_key = ?`,
      )
      .get(investigationId, stage.key) as
      | {
          status: string;
          processing_mode: ProcessingMode;
          summary: string;
          output_json: string;
        }
      | undefined;

    // Never re-execute already completed/skipped/warning stages during resume/retry
    if (
      existingStage &&
      (existingStage.status === 'completed' ||
        existingStage.status === 'skipped' ||
        existingStage.status === 'warning')
    ) {
      return {
        status: existingStage.status,
        mode: existingStage.processing_mode,
        summary: existingStage.summary,
        output: JSON.parse(existingStage.output_json) as Record<string, unknown>,
      };
    }

    let attempt = 0;
    const stageStartTotal = Date.now();

    while (attempt <= this.maxRetries) {
      if (this.isCancelled(investigationId, signal)) {
        throw new OrchestrationError('CANCELLED', 'Investigation cancelled.', false);
      }

      attempt += 1;
      const stageStartIso = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE investigation_stages
           SET status = 'running', attempt_number = ?, started_at = COALESCE(started_at, ?), error_code = NULL, error_message = NULL
           WHERE investigation_id = ? AND stage_key = ?`,
        )
        .run(attempt, stageStartIso, investigationId, stage.key);

      this.logger.info('STAGE_STARTED', {
        investigationId,
        stageKey: stage.key,
        metadata: { attempt },
      });

      const stageController = new AbortController();
      const onParentAbort = () => stageController.abort();
      signal.addEventListener('abort', onParentAbort, { once: true });
      const timeoutTimer = setTimeout(() => stageController.abort(), this.stageTimeoutMs);

      try {
        const timeoutPromise = new Promise<never>((_res, rej) => {
          const onAbort = () => {
            if (signal.aborted) {
              rej(new OrchestrationError('CANCELLED', 'Investigation cancelled.', false));
            } else {
              rej(
                new TransientOrchestrationError(
                  'STAGE_TIMEOUT',
                  `Stage ${stage.key} exceeded timeout (${this.stageTimeoutMs}ms).`,
                ),
              );
            }
          };
          if (stageController.signal.aborted) {
            onAbort();
          } else {
            stageController.signal.addEventListener('abort', onAbort, { once: true });
          }
        });

        const stageWork = async () => {
          if (this.beforeStageHook) {
            await this.beforeStageHook({
              investigationId,
              subjectReportId,
              stageKey: stage.key,
              attempt,
              signal: stageController.signal,
            });
          }
          return fn(attempt, stageController.signal);
        };

        const res = await Promise.race([stageWork(), timeoutPromise]);
        const durationMs = Math.max(1, Date.now() - stageStartTotal);

        this.db
          .prepare(
            `UPDATE investigation_stages
             SET status = ?, processing_mode = ?, attempt_number = ?, duration_ms = ?,
                 summary = ?, output_json = ?, completed_at = ?
             WHERE investigation_id = ? AND stage_key = ?`,
          )
          .run(
            res.status,
            res.mode ?? 'deterministic-local',
            attempt,
            durationMs,
            res.summary,
            JSON.stringify(res.output),
            new Date().toISOString(),
            investigationId,
            stage.key,
          );

        this.logger.info('STAGE_COMPLETED', {
          investigationId,
          stageKey: stage.key,
          metadata: { status: res.status, durationMs, attempt },
        });

        return res;
      } catch (err) {
        const isOrch = err instanceof OrchestrationError;
        const code = isOrch ? err.code : 'STAGE_EXECUTION_ERROR';
        const message = err instanceof Error ? err.message : 'Stage execution error';
        const retryable = isOrch ? err.retryable : false;

        if (!retryable || attempt > this.maxRetries) {
          const durationMs = Math.max(1, Date.now() - stageStartTotal);
          this.db
            .prepare(
              `UPDATE investigation_stages
               SET status = ?, attempt_number = ?, duration_ms = ?, error_code = ?, error_message = ?, completed_at = ?
               WHERE investigation_id = ? AND stage_key = ?`,
            )
            .run(
              code === 'CANCELLED' ? 'cancelled' : 'failed',
              attempt,
              durationMs,
              code,
              message,
              new Date().toISOString(),
              investigationId,
              stage.key,
            );

          throw isOrch ? err : new PermanentOrchestrationError(code, message);
        }

        // Transient failure -> record retry attempt with exponential backoff + jitter
        const expDelay = Math.min(
          this.maxRetryDelayMs,
          this.baseRetryDelayMs * Math.pow(2, attempt - 1),
        );
        const jitter = Math.floor(Math.random() * Math.max(5, Math.round(expDelay * 0.35)));
        const delayMs = expDelay + jitter;

        this.db
          .prepare(
            `INSERT INTO investigation_retry_attempts (
              id, investigation_id, stage_key, attempt_number, delay_ms, error_code, error_message
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            `RET-${crypto.randomUUID().slice(0, 8)}`,
            investigationId,
            stage.key,
            attempt,
            delayMs,
            code,
            message,
          );

        this.db
          .prepare('UPDATE investigation_runs SET retry_count = retry_count + 1 WHERE id = ?')
          .run(investigationId);

        this.logger.warn('STAGE_RETRY_SCHEDULED', {
          investigationId,
          stageKey: stage.key,
          metadata: { attempt, delayMs, code },
        });

        await sleep(delayMs, signal);
      } finally {
        clearTimeout(timeoutTimer);
        signal.removeEventListener('abort', onParentAbort);
      }
    }

    throw new PermanentOrchestrationError('RETRY_EXHAUSTED', `Retries exhausted on ${stage.key}.`);
  }

  private async executeInvestigation(investigationId: string): Promise<void> {
    const controller = new AbortController();
    this.runningControllers.set(investigationId, controller);
    const runStart = Date.now();
    const warnings: string[] = [];
    let processingMode: ProcessingMode = 'deterministic-local';

    const invRow = this.db
      .prepare('SELECT subject_report_id, warnings_json FROM investigation_runs WHERE id = ?')
      .get(investigationId) as { subject_report_id: string; warnings_json: string } | undefined;

    if (!invRow) return;

    const existingWarnings = JSON.parse(invRow.warnings_json) as string[];
    warnings.push(...existingWarnings);

    let slotAcquired = false;
    try {
      await this.acquireSlot(controller.signal);
      slotAcquired = true;

      if (this.isCancelled(investigationId, controller.signal)) {
        throw new OrchestrationError('CANCELLED', 'Investigation cancelled.', false);
      }

      // 1. request_received -> validating
      this.transitionState(investigationId, 'validating', {
        currentStage: 'request_received',
        startedAt: new Date().toISOString(),
      });

      await this.runStageWithReliability(
        investigationId,
        invRow.subject_report_id,
        ORCHESTRATION_STAGES[0]!,
        controller.signal,
        async () => ({
          status: 'completed',
          summary: `Accepted orchestration request for report ${invRow.subject_report_id}.`,
          output: { reportId: invRow.subject_report_id },
        }),
      );

      // 2. input_validation -> analyzing
      this.db
        .prepare("UPDATE investigation_runs SET current_stage = 'input_validation' WHERE id = ?")
        .run(investigationId);

      let subject!: DbReportRow;
      await this.runStageWithReliability(
        investigationId,
        invRow.subject_report_id,
        ORCHESTRATION_STAGES[1]!,
        controller.signal,
        async () => {
          const row = this.db
            .prepare('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL')
            .get(invRow.subject_report_id) as DbReportRow | undefined;
          if (!row) {
            throw new PermanentOrchestrationError(
              'REPORT_DELETED_OR_MISSING',
              'Subject report is missing or deleted.',
            );
          }
          if (!row.title || !row.description || row.title.trim().length < 2) {
            throw new PermanentOrchestrationError(
              'INVALID_REPORT_INPUT',
              'Subject report is missing required title or description.',
            );
          }
          subject = row;
          return {
            status: 'completed',
            summary: `Validated ${row.report_type} report "${row.title}" (private clues excluded).`,
            output: {
              reportId: row.id,
              reportType: row.report_type,
              category: row.category,
              privateCluesAccessed: false,
            },
          };
        },
      );
      if (!subject) {
        subject = this.db
          .prepare('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL')
          .get(invRow.subject_report_id) as unknown as DbReportRow;
      }

      // 3. visual_analysis
      this.transitionState(investigationId, 'analyzing', { currentStage: 'visual_analysis' });
      let subjectVisual: ExtractedVisualFeatures | null = null;
      const visualStageRes = await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[2]!,
        controller.signal,
        async () => {
          try {
            subjectVisual = await ensureVisualFeaturesForReport(this.db, this.config, subject.id);
            if (!subjectVisual) {
              return {
                status: 'skipped',
                summary: 'No public photo uploaded; visual modality weight redistributed.',
                output: { photoPresent: false },
              };
            }
            if (!subjectVisual.supported) {
              return {
                status: 'warning',
                summary: subjectVisual.notes,
                warning: subjectVisual.notes,
                output: { supported: false },
              };
            }
            return {
              status: 'completed',
              summary: `Extracted 64-bit dHash (${subjectVisual.dhashHex}) and dominant palette (${subjectVisual.dominantColors.join(', ')}).`,
              output: {
                supported: true,
                dhashHex: subjectVisual.dhashHex,
                dominantColors: subjectVisual.dominantColors,
                qualityScore: subjectVisual.qualityScore,
              },
            };
          } catch (err) {
            // Partial failure tolerance: visual extraction error degrades to text+context rather than aborting
            const msg = err instanceof Error ? err.message : 'Visual decode warning';
            return {
              status: 'warning',
              summary: `Visual analysis degraded cleanly (${msg}); continuing with text & context signals.`,
              warning: `Visual analysis skipped due to decode error: ${msg}`,
              output: { degraded: true },
            };
          }
        },
      );
      if (visualStageRes.warning) warnings.push(visualStageRes.warning);
      if (!subjectVisual) {
        subjectVisual = await ensureVisualFeaturesForReport(this.db, this.config, subject.id).catch(
          () => null,
        );
      }

      // 4. description_analysis
      this.db
        .prepare("UPDATE investigation_runs SET current_stage = 'description_analysis' WHERE id = ?")
        .run(investigationId);
      let subjectText!: ExtractedTextFeatures;
      const descStageRes = await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[3]!,
        controller.signal,
        async (_attempt, stageSignal) => {
          subjectText = ensureTextFeaturesForReport(this.db, subject);
          const aiRes = await optionalGeminiDescriptionEnrichment(
            `${subject.title}. ${subject.description}`,
            {
              ...this.aiOptions,
              signal: stageSignal,
              logger: this.logger,
              investigationId,
            },
          );
          processingMode = aiRes.mode;
          const hadFallback = Boolean(aiRes.fallbackReason);
          const hasInjection = subjectText.injectionFlags.length > 0;
          const warnMsg = hadFallback
            ? `Optional Gemini enrichment fallback (${aiRes.fallbackReason}); deterministic baseline used.`
            : hasInjection
              ? 'Prompt-injection pattern detected in description; isolated strictly as untrusted data.'
              : undefined;
          return {
            status: hadFallback || hasInjection ? 'warning' : 'completed',
            mode: aiRes.mode,
            summary: `Extracted attributes (color=${subjectText.extractedAttributes.colorGroup ?? 'none'}, brand=${subjectText.extractedAttributes.brand ?? 'none'}, marks=${subjectText.distinctiveTokens.length}). ${aiRes.note}`,
            warning: warnMsg,
            output: {
              extractedAttributes: subjectText.extractedAttributes,
              distinctiveTokens: subjectText.distinctiveTokens,
              injectionFlags: subjectText.injectionFlags,
              providerAttempts: aiRes.attempts,
              providerFallback: aiRes.fallbackReason ?? null,
            },
          };
        },
      );
      if (descStageRes.mode) processingMode = descStageRes.mode;
      if (descStageRes.warning) warnings.push(descStageRes.warning);
      if (!subjectText) {
        subjectText = ensureTextFeaturesForReport(this.db, subject);
      }

      // 5. context_analysis
      this.db
        .prepare("UPDATE investigation_runs SET current_stage = 'context_analysis' WHERE id = ?")
        .run(investigationId);
      await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[4]!,
        controller.signal,
        async () => ({
          status: 'completed',
          summary: `Prepared Campus Zone Graph node (${subject.campus_zone_id}) and event timestamp (${subject.event_at}).`,
          output: { campusZoneId: subject.campus_zone_id, eventAt: subject.event_at },
        }),
      );

      // 6. candidate_retrieval
      this.transitionState(investigationId, 'retrieving_candidates', {
        currentStage: 'candidate_retrieval',
      });
      let compatibleCandidates: DbReportRow[] = [];
      await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[5]!,
        controller.signal,
        async () => {
          const oppositeType = subject.report_type === 'lost' ? 'found' : 'lost';
          const allOpposite = this.db
            .prepare(
              `SELECT * FROM reports
               WHERE report_type = ? AND is_demo = ? AND deleted_at IS NULL AND status != 'archived'`,
            )
            .all(oppositeType, subject.is_demo) as unknown as DbReportRow[];

          compatibleCandidates = allOpposite.filter((cand) => {
            const ctx = compareContextSignals({
              lostCategory: subject.report_type === 'lost' ? subject.category : cand.category,
              foundCategory: subject.report_type === 'found' ? subject.category : cand.category,
              lostZoneId:
                subject.report_type === 'lost' ? subject.campus_zone_id : cand.campus_zone_id,
              foundZoneId:
                subject.report_type === 'found' ? subject.campus_zone_id : cand.campus_zone_id,
              lostEventAt: subject.report_type === 'lost' ? subject.event_at : cand.event_at,
              foundEventAt: subject.report_type === 'found' ? subject.event_at : cand.event_at,
            });
            return ctx.categoryCompatible;
          });

          return {
            status: 'completed',
            summary: `Filtered ${allOpposite.length} opposite-type reports to ${compatibleCandidates.length} category-compatible candidate(s).`,
            output: {
              totalOpposite: allOpposite.length,
              compatibleCount: compatibleCandidates.length,
              candidateIds: compatibleCandidates.map((c) => c.id),
            },
          };
        },
      );
      if (compatibleCandidates.length === 0) {
        const oppositeType = subject.report_type === 'lost' ? 'found' : 'lost';
        const allOpposite = this.db
          .prepare(
            `SELECT * FROM reports WHERE report_type = ? AND is_demo = ? AND deleted_at IS NULL AND status != 'archived'`,
          )
          .all(oppositeType, subject.is_demo) as unknown as DbReportRow[];
        compatibleCandidates = allOpposite.filter((cand) =>
          compareContextSignals({
            lostCategory: subject.report_type === 'lost' ? subject.category : cand.category,
            foundCategory: subject.report_type === 'found' ? subject.category : cand.category,
            lostZoneId:
              subject.report_type === 'lost' ? subject.campus_zone_id : cand.campus_zone_id,
            foundZoneId:
              subject.report_type === 'found' ? subject.campus_zone_id : cand.campus_zone_id,
            lostEventAt: subject.report_type === 'lost' ? subject.event_at : cand.event_at,
            foundEventAt: subject.report_type === 'found' ? subject.event_at : cand.event_at,
          }).categoryCompatible,
        );
      }

      // 7. match_ranking
      this.transitionState(investigationId, 'ranking', { currentStage: 'match_ranking' });
      let scoredPairs: Array<{
        lost: DbReportRow;
        found: DbReportRow;
        scored: ScoredCandidateOutput;
      }> = [];

      await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[6]!,
        controller.signal,
        async () => {
          const pairs: typeof scoredPairs = [];
          for (const cand of compatibleCandidates) {
            const candVisual = await ensureVisualFeaturesForReport(this.db, this.config, cand.id).catch(
              () => null,
            );
            const candText = ensureTextFeaturesForReport(this.db, cand);
            const lost = subject.report_type === 'lost' ? subject : cand;
            const found = subject.report_type === 'found' ? subject : cand;
            const lostVisual = subject.report_type === 'lost' ? subjectVisual : candVisual;
            const foundVisual = subject.report_type === 'found' ? subjectVisual : candVisual;
            const lostText = subject.report_type === 'lost' ? subjectText : candText;
            const foundText = subject.report_type === 'found' ? subjectText : candText;

            const scored = scoreCandidatePair({
              lostReport: {
                id: lost.id,
                reportType: 'lost',
                title: lost.title,
                category: lost.category,
                description: lost.description,
                color: lost.color,
                brand: lost.brand,
                model: lost.model,
                campusZoneId: lost.campus_zone_id,
                eventAt: lost.event_at,
              },
              foundReport: {
                id: found.id,
                reportType: 'found',
                title: found.title,
                category: found.category,
                description: found.description,
                color: found.color,
                brand: found.brand,
                model: found.model,
                campusZoneId: found.campus_zone_id,
                eventAt: found.event_at,
              },
              lostVisual,
              foundVisual,
              lostText,
              foundText,
              processingMode,
            });
            pairs.push({ lost, found, scored });
          }
          pairs.sort((a, b) => b.scored.rankingScore - a.scored.rankingScore);
          scoredPairs = pairs;
          const top = pairs[0];
          return {
            status: 'completed',
            mode: processingMode,
            summary: top
              ? `Ranked ${pairs.length} candidate(s); top candidate ${top.found.id} scored ${top.scored.rankingScore}/100 (${top.scored.confidenceLevel}).`
              : 'No compatible candidates available to rank.',
            output: {
              rankedCount: pairs.length,
              topCandidateScore: top?.scored.rankingScore ?? null,
            },
          };
        },
      );

      // 8. evidence_assembly
      this.transitionState(investigationId, 'assembling_evidence', {
        currentStage: 'evidence_assembly',
      });
      await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[7]!,
        controller.signal,
        async () => {
          const top = scoredPairs[0];
          return {
            status: 'completed',
            mode: processingMode,
            summary: top
              ? `Assembled ${top.scored.supportingSignals.length} supporting, ${top.scored.conflictingSignals.length} conflicting, and ${top.scored.missingEvidence.length} missing signals.`
              : 'No candidate evidence pairs to assemble.',
            output: {
              supportingCount: top?.scored.supportingSignals.length ?? 0,
              conflictingCount: top?.scored.conflictingSignals.length ?? 0,
              missingCount: top?.scored.missingEvidence.length ?? 0,
              humanVerificationRequired: true,
            },
          };
        },
      );

      // 9. result_persistence
      this.db
        .prepare("UPDATE investigation_runs SET current_stage = 'result_persistence' WHERE id = ?")
        .run(investigationId);
      const persistedMatchIds: string[] = [];
      await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[8]!,
        controller.signal,
        async () => {
          this.db.exec('BEGIN;');
          try {
            const upsertMatch = this.db.prepare(
              `INSERT INTO candidate_matches (
                id, investigation_id, lost_report_id, found_report_id, ranking_score, confidence_level,
                score_components_json, matching_attributes_json, supporting_signals_json, conflicting_signals_json,
                missing_evidence_json, why_ranked_high, needs_human_verification, recommended_action, status, is_demo
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
              ON CONFLICT(lost_report_id, found_report_id) DO UPDATE SET
                investigation_id = excluded.investigation_id,
                ranking_score = excluded.ranking_score,
                confidence_level = excluded.confidence_level,
                score_components_json = excluded.score_components_json,
                matching_attributes_json = excluded.matching_attributes_json,
                supporting_signals_json = excluded.supporting_signals_json,
                conflicting_signals_json = excluded.conflicting_signals_json,
                missing_evidence_json = excluded.missing_evidence_json,
                why_ranked_high = excluded.why_ranked_high,
                needs_human_verification = excluded.needs_human_verification,
                recommended_action = excluded.recommended_action,
                updated_at = datetime('now')
              RETURNING id`,
            );

            for (const pair of scoredPairs) {
              const isDemo = pair.lost.is_demo === 1 && pair.found.is_demo === 1 ? 1 : 0;
              const row = upsertMatch.get(
                `MAT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
                investigationId,
                pair.lost.id,
                pair.found.id,
                pair.scored.rankingScore,
                pair.scored.confidenceLevel,
                JSON.stringify(pair.scored.scoreComponents),
                JSON.stringify(pair.scored.matchingAttributes),
                JSON.stringify(pair.scored.supportingSignals),
                JSON.stringify(pair.scored.conflictingSignals),
                JSON.stringify(pair.scored.missingEvidence),
                pair.scored.whyRankedHigh,
                pair.scored.needsHumanVerification,
                pair.scored.recommendedAction,
                isDemo,
              ) as { id: string };
              persistedMatchIds.push(row.id);
            }
            if (subject.is_demo === 0 && scoredPairs.length > 0 && scoredPairs[0]!.scored.rankingScore >= 50) {
              const best = scoredPairs[0]!;
              createNotification(this.db, {
                userId: subject.reporter_id,
                type: 'potential_match',
                title: `Potential Match Found (${best.scored.rankingScore}/100)`,
                body: `AI orchestration matched "${subject.title}" against a candidate report (${best.scored.confidenceLevel} alignment). Proceed to blind verification.`,
                linkPath: '/matches',
                dedupKey: `match:${subject.id}:${persistedMatchIds[0] ?? best.found.id}`,
                relatedReportId: subject.id,
                relatedInvestigationId: investigationId,
              });
            }
            this.db.exec('COMMIT;');
          } catch (err) {
            this.db.exec('ROLLBACK;');
            throw err;
          }

          return {
            status: 'completed',
            summary: `Persisted ${persistedMatchIds.length} candidate match record(s) idempotently.`,
            output: { matchIds: persistedMatchIds },
          };
        },
      );

      // 10. investigation_completion
      this.db
        .prepare("UPDATE investigation_runs SET current_stage = 'investigation_completion' WHERE id = ?")
        .run(investigationId);

      const uniqueWarnings = Array.from(new Set(warnings));
      const finalState: InvestigationState =
        uniqueWarnings.length > 0 ? 'completed_with_warnings' : 'completed';
      const totalDurationMs = Math.max(1, Date.now() - runStart);
      const top = scoredPairs[0];
      const summary = top
        ? `Analyzed ${compatibleCandidates.length} compatible candidate(s) in ${totalDurationMs}ms (${processingMode}). Top candidate ${top.lost.id} ↔ ${top.found.id} scored ${top.scored.rankingScore}/100 (${top.scored.confidenceLevel}).`
        : `Analyzed "${subject.title}" in ${totalDurationMs}ms; no compatible candidates found yet.`;

      await this.runStageWithReliability(
        investigationId,
        subject.id,
        ORCHESTRATION_STAGES[9]!,
        controller.signal,
        async () => ({
          status: uniqueWarnings.length > 0 ? 'warning' : 'completed',
          mode: processingMode,
          summary:
            uniqueWarnings.length > 0
              ? `Completed with ${uniqueWarnings.length} warning(s). Human verification remains authoritative.`
              : 'All 10 stages completed cleanly. Human verification remains authoritative.',
          output: { finalState, totalDurationMs, warningCount: uniqueWarnings.length },
        }),
      );

      this.transitionState(investigationId, finalState, {
        currentStage: 'investigation_completion',
        processingMode,
        warnings: uniqueWarnings,
        unresolvedQuestions: top ? top.scored.missingEvidence.slice(0, 3) : [],
        resultMatchIds: persistedMatchIds,
        totalDurationMs,
        summary,
        completedAt: new Date().toISOString(),
      });

      this.logger.info('INVESTIGATION_COMPLETED', {
        investigationId,
        stageKey: 'investigation_completion',
        metadata: { finalState, totalDurationMs, warningCount: uniqueWarnings.length },
      });
    } catch (err) {
      const totalDurationMs = Math.max(1, Date.now() - runStart);
      const isCancelled =
        (err instanceof OrchestrationError && err.code === 'CANCELLED') ||
        this.isCancelled(investigationId, controller.signal);

      if (isCancelled) {
        const curr = this.getInvestigationState(investigationId);
        if (!TERMINAL_STATES.has(curr)) {
          this.transitionState(investigationId, 'cancelled', {
            summary: 'Investigation cancelled cleanly; completed stage results preserved.',
            totalDurationMs,
            completedAt: new Date().toISOString(),
          });
        }
        this.db
          .prepare(
            "UPDATE investigation_stages SET status = 'cancelled' WHERE investigation_id = ? AND status IN ('pending', 'running')",
          )
          .run(investigationId);
      } else {
        const code = err instanceof OrchestrationError ? err.code : 'ORCHESTRATION_FAILED';
        const message = err instanceof Error ? err.message : 'Investigation failed unexpectedly.';
        const curr = this.getInvestigationState(investigationId);
        if (!TERMINAL_STATES.has(curr)) {
          this.transitionState(investigationId, 'failed', {
            errorCode: code,
            errorMessage: message,
            warnings: Array.from(new Set(warnings)),
            totalDurationMs,
            summary: `Investigation failed (${code}): ${message}`,
          });
        }
        this.logger.error('INVESTIGATION_FAILED', {
          investigationId,
          metadata: { code, message, totalDurationMs },
        });
      }
    } finally {
      this.runningControllers.delete(investigationId);
      if (slotAcquired) this.releaseSlot();
    }
  }
}
