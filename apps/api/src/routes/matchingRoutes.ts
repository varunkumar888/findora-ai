import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { writeAuditLog } from '../services/auditService.js';
import {
  getInvestigationDetail,
  listCandidateMatches,
  listInvestigations,
} from '../ai/investigationService.js';
import {
  InvestigationOrchestrator,
  OrchestrationError,
} from '../orchestration/orchestrator.js';

const startInvestigationSchema = z.object({
  reportId: z.string().min(1, 'reportId is required'),
  idempotencyKey: z.string().min(1).max(120).optional(),
  force: z.boolean().optional(),
  async: z.boolean().optional(),
});

const retryBodySchema = z
  .object({
    async: z.boolean().optional(),
  })
  .optional();

function mapOrchestrationError(err: unknown): never {
  if (err instanceof OrchestrationError) {
    if (err.code === 'NOT_FOUND' || err.code === 'REPORT_NOT_FOUND') {
      throw new ApiError(404, err.code, err.message);
    }
    if (err.code === 'NOT_RETRYABLE_STATE' || err.code === 'ALREADY_TERMINAL') {
      throw new ApiError(409, err.code, err.message);
    }
    if (err.code === 'INVALID_REPORT_INPUT') {
      throw new ApiError(400, err.code, err.message);
    }
    throw new ApiError(500, err.code, err.message);
  }
  throw err;
}

export function createMatchingRouter(
  db: DatabaseSync,
  config: AppConfig,
  sharedOrchestrator?: InvestigationOrchestrator,
) {
  const router = Router();
  const orchestrator = sharedOrchestrator ?? new InvestigationOrchestrator(db, config);
  const { requireAuth } = createAuthMiddleware(db, config);
  const investigationActionLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    keyPrefix: 'investigations-action',
  });

  function requireInvestigationAccess(
    investigationId: string,
    authUser: { id: string; role: 'student' | 'moderator' } | null | undefined,
    requireAuthenticatedUser: boolean,
  ) {
    const detail = getInvestigationDetail(db, investigationId);
    if (!detail) {
      throw new ApiError(404, 'NOT_FOUND', 'Investigation not found.');
    }

    if (!detail.isDemo || requireAuthenticatedUser) {
      if (!authUser) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication is required for this investigation.');
      }
      if (!detail.isDemo && detail.reporterId !== authUser.id && authUser.role !== 'moderator') {
        throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to access this investigation.');
      }
      if (requireAuthenticatedUser && detail.isDemo && detail.reporterId !== authUser.id && authUser.role !== 'moderator') {
        throw new ApiError(403, 'FORBIDDEN', 'Only the owner or moderator can modify this investigation.');
      }
    }

    const { reporterId: _r, ...publicDetail } = detail;
    return publicDetail;
  }

  router.get('/matches', (req, res) => {
    const confidence = typeof req.query.confidence === 'string' ? req.query.confidence : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const includeDemo = req.query.includeDemo !== 'false';

    const matches = listCandidateMatches(db, { confidence, q, includeDemo });
    res.json({ matches });
  });

  router.get('/investigations', (req, res) => {
    const investigations = listInvestigations(
      db,
      req.authUser ? { id: req.authUser.id, role: req.authUser.role } : undefined,
    );
    res.json({ investigations });
  });

  router.post(
    '/investigations',
    requireAuth,
    investigationActionLimiter,
    async (req, res, next) => {
      try {
        const parsed = startInvestigationSchema.parse(req.body);
        const report = db
          .prepare('SELECT id, reporter_id FROM reports WHERE id = ? AND deleted_at IS NULL')
          .get(parsed.reportId) as { id: string; reporter_id: string } | undefined;

        if (!report) {
          throw new ApiError(404, 'REPORT_NOT_FOUND', 'Report not found.');
        }

        if (report.reporter_id !== req.authUser!.id && req.authUser!.role !== 'moderator') {
          throw new ApiError(
            403,
            'FORBIDDEN',
            'Only the report owner or moderator can start an investigation.',
          );
        }

        const started = await orchestrator.startInvestigation({
          reportId: report.id,
          createdById: req.authUser!.id,
          idempotencyKey: parsed.idempotencyKey,
          force: parsed.force,
          awaitCompletion: parsed.async !== true,
        });

        writeAuditLog(db, {
          actorId: req.authUser!.id,
          actorRole: req.authUser!.role,
          action: 'START_INVESTIGATION',
          resourceType: 'investigation',
          resourceId: started.investigationId,
          metadata: {
            reportId: report.id,
            deduplicated: started.deduplicated,
            async: parsed.async === true,
          },
          ipAddress: req.ip,
        });

        const detail = getInvestigationDetail(db, started.investigationId);
        if (!detail) {
          throw new ApiError(500, 'INVESTIGATION_HYDRATION_FAILED', 'Unable to load started investigation.');
        }
        const { reporterId: _r, ...publicDetail } = detail;

        const statusCode = started.deduplicated ? 200 : parsed.async ? 202 : 201;
        res.status(statusCode).json({
          ...publicDetail,
          deduplicated: started.deduplicated,
        });
      } catch (err) {
        try {
          mapOrchestrationError(err);
        } catch (mapped) {
          next(mapped);
        }
      }
    },
  );

  router.post(
    '/investigations/run/:reportId',
    requireAuth,
    investigationActionLimiter,
    async (req, res, next) => {
      try {
        const reportId = String(req.params.reportId ?? '');
        const report = db
          .prepare('SELECT id, reporter_id FROM reports WHERE id = ? AND deleted_at IS NULL')
          .get(reportId) as { id: string; reporter_id: string } | undefined;

        if (!report) {
          throw new ApiError(404, 'NOT_FOUND', 'Report not found.');
        }

        if (report.reporter_id !== req.authUser!.id && req.authUser!.role !== 'moderator') {
          throw new ApiError(
            403,
            'FORBIDDEN',
            'Only the report owner or moderator can trigger re-investigation.',
          );
        }

        const started = await orchestrator.startInvestigation({
          reportId: report.id,
          createdById: req.authUser!.id,
          awaitCompletion: true,
        });

        writeAuditLog(db, {
          actorId: req.authUser!.id,
          actorRole: req.authUser!.role,
          action: 'RUN_INVESTIGATION',
          resourceType: 'investigation',
          resourceId: started.investigationId,
          metadata: { reportId: report.id },
          ipAddress: req.ip,
        });

        const detail = getInvestigationDetail(db, started.investigationId);
        if (!detail) {
          throw new ApiError(500, 'INVESTIGATION_HYDRATION_FAILED', 'Unable to load completed investigation.');
        }
        const { reporterId: _r, ...publicDetail } = detail;
        res.status(201).json(publicDetail);
      } catch (err) {
        try {
          mapOrchestrationError(err);
        } catch (mapped) {
          next(mapped);
        }
      }
    },
  );

  router.get('/investigations/:id', (req, res) => {
    const publicDetail = requireInvestigationAccess(
      String(req.params.id ?? ''),
      req.authUser,
      false,
    );
    res.json(publicDetail);
  });

  router.get('/investigations/:id/stages', (req, res) => {
    const detail = requireInvestigationAccess(
      String(req.params.id ?? ''),
      req.authUser,
      false,
    );
    res.json({
      investigationId: detail.id,
      state: detail.state,
      currentStage: detail.currentStage,
      retryCount: detail.retryCount,
      maxRetries: detail.maxRetries,
      cancelRequested: detail.cancelRequested,
      warnings: detail.warnings,
      errorCode: detail.errorCode,
      errorMessage: detail.errorMessage,
      stages: detail.stages,
      retryHistory: detail.retryHistory,
    });
  });

  router.get('/investigations/:id/results', (req, res) => {
    const detail = requireInvestigationAccess(
      String(req.params.id ?? ''),
      req.authUser,
      false,
    );
    res.json({
      investigationId: detail.id,
      state: detail.state,
      summary: detail.summary,
      candidateMatches: detail.candidateMatches,
      evidenceGraph: detail.evidenceGraph,
      unresolvedQuestions: detail.unresolvedQuestions,
      warnings: detail.warnings,
    });
  });

  router.post(
    '/investigations/:id/retry',
    requireAuth,
    investigationActionLimiter,
    async (req, res, next) => {
      try {
        const investigationId = String(req.params.id ?? '');
        requireInvestigationAccess(investigationId, req.authUser, true);
        const parsed = retryBodySchema.parse(req.body);
        const awaitCompletion = parsed?.async !== true;

        await orchestrator.retryInvestigation(investigationId, awaitCompletion);

        writeAuditLog(db, {
          actorId: req.authUser!.id,
          actorRole: req.authUser!.role,
          action: 'RETRY_INVESTIGATION',
          resourceType: 'investigation',
          resourceId: investigationId,
          ipAddress: req.ip,
        });

        const updated = requireInvestigationAccess(investigationId, req.authUser, false);
        res.status(awaitCompletion ? 200 : 202).json(updated);
      } catch (err) {
        try {
          mapOrchestrationError(err);
        } catch (mapped) {
          next(mapped);
        }
      }
    },
  );

  router.post(
    '/investigations/:id/cancel',
    requireAuth,
    investigationActionLimiter,
    (req, res, next) => {
      try {
        const investigationId = String(req.params.id ?? '');
        requireInvestigationAccess(investigationId, req.authUser, true);

        orchestrator.cancelInvestigation(investigationId);

        writeAuditLog(db, {
          actorId: req.authUser!.id,
          actorRole: req.authUser!.role,
          action: 'CANCEL_INVESTIGATION',
          resourceType: 'investigation',
          resourceId: investigationId,
          ipAddress: req.ip,
        });

        const updated = requireInvestigationAccess(investigationId, req.authUser, false);
        res.status(200).json(updated);
      } catch (err) {
        try {
          mapOrchestrationError(err);
        } catch (mapped) {
          next(mapped);
        }
      }
    },
  );

  return router;
}
