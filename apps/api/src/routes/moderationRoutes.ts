import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { writeAuditLog } from '../services/auditService.js';

const updateCaseSchema = z.object({
  status: z.enum(['open', 'investigating', 'resolved', 'dismissed']),
  resolutionNotes: z.string().trim().min(3).max(500),
});

export function createModerationRouter(db: DatabaseSync, config: AppConfig) {
  const router = Router();
  const { requireRole } = createAuthMiddleware(db, config);

  // Every route requires server-verified moderator role
  router.use(requireRole('moderator'));

  router.get('/cases', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const rows = (
      status
        ? db
            .prepare('SELECT * FROM moderation_cases WHERE status = ? ORDER BY created_at DESC')
            .all(status)
        : db.prepare('SELECT * FROM moderation_cases ORDER BY created_at DESC').all()
    ) as Array<{
      id: string;
      target_type: string;
      target_id: string;
      title: string;
      reason: string;
      severity: string;
      status: string;
      resolution_notes: string | null;
      created_at: string;
    }>;

    res.json({
      cases: rows.map((c) => ({
        id: c.id,
        targetType: c.target_type,
        targetId: c.target_id,
        title: c.title,
        reason: c.reason,
        severity: c.severity,
        status: c.status,
        resolutionNotes: c.resolution_notes ?? undefined,
        createdAt: c.created_at,
      })),
    });
  });

  router.patch('/cases/:id', (req, res) => {
    const parsed = updateCaseSchema.parse(req.body);
    const existing = db
      .prepare('SELECT id, status FROM moderation_cases WHERE id = ?')
      .get(String(req.params.id ?? '')) as { id: string; status: string } | undefined;

    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Moderation case not found.');
    }

    db.exec('BEGIN;');
    try {
      db.prepare(
        `UPDATE moderation_cases
         SET status = ?, resolution_notes = ?, assigned_moderator_id = ?, updated_at = datetime('now')
         WHERE id = ?`,
      ).run(parsed.status, parsed.resolutionNotes, req.authUser!.id, existing.id);

      writeAuditLog(db, {
        actorId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: `MODERATION_${parsed.status.toUpperCase()}`,
        resourceType: 'moderation_case',
        resourceId: existing.id,
        metadata: {
          previousStatus: existing.status,
          resolutionNotes: parsed.resolutionNotes,
        },
        ipAddress: req.ip,
      });
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    res.json({ ok: true });
  });

  router.get('/audit-logs', (req, res) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50) || 50));
    const rows = db
      .prepare(
        `SELECT a.*, u.full_name AS actor_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.created_at DESC, a.rowid DESC
         LIMIT ?`,
      )
      .all(limit) as Array<{
      id: string;
      actor_name: string | null;
      actor_role: string;
      action: string;
      resource_type: string;
      resource_id: string;
      metadata_json: string;
      created_at: string;
    }>;

    res.json({
      auditLogs: rows.map((r) => ({
        id: r.id,
        actorName: r.actor_name ?? 'System',
        actorRole: r.actor_role,
        action: r.action,
        resourceType: r.resource_type,
        resourceId: r.resource_id,
        detail: r.metadata_json,
        createdAt: r.created_at,
      })),
    });
  });

  router.get('/pilot-metrics', (_req, res) => {
    const scalar = (sql: string) =>
      (db.prepare(sql).get() as { cnt: number } | undefined)?.cnt ?? 0;

    const matchDurations = db
      .prepare(
        `SELECT (unixepoch(cm.created_at) - unixepoch(r.created_at)) AS delta_sec
         FROM candidate_matches cm
         JOIN reports r ON r.id = cm.lost_report_id
         WHERE cm.is_demo = 0 AND r.is_demo = 0 AND r.deleted_at IS NULL
         ORDER BY delta_sec ASC`,
      )
      .all() as Array<{ delta_sec: number }>;

    const recoveryDurations = db
      .prepare(
        `SELECT (unixepoch(h.updated_at) - unixepoch(r.created_at)) / 3600.0 AS delta_hours
         FROM handovers h
         JOIN verification_sessions vs ON vs.id = h.verification_session_id
         JOIN reports r ON r.id = vs.lost_report_id
         WHERE h.status = 'completed' AND r.is_demo = 0 AND r.deleted_at IS NULL
         ORDER BY delta_hours ASC`,
      )
      .all() as Array<{ delta_hours: number }>;

    const medianOf = (arr: number[]): number | null => {
      if (arr.length === 0) return null;
      const mid = Math.floor(arr.length / 2);
      const val =
        arr.length % 2 === 1 ? arr[mid]! : (arr[mid - 1]! + arr[mid]!) / 2;
      return Number(Math.max(0, val).toFixed(2));
    };

    res.json({
      scopeNote: 'Strictly aggregate non-PII counts over live (is_demo = 0) pilot records.',
      registeredUsers: scalar(
        "SELECT COUNT(*) AS cnt FROM users WHERE deleted_at IS NULL AND id NOT LIKE 'USR-DEMO-%'",
      ),
      lostReports: scalar(
        "SELECT COUNT(*) AS cnt FROM reports WHERE report_type = 'lost' AND is_demo = 0 AND deleted_at IS NULL",
      ),
      foundReports: scalar(
        "SELECT COUNT(*) AS cnt FROM reports WHERE report_type = 'found' AND is_demo = 0 AND deleted_at IS NULL",
      ),
      potentialMatches: scalar(
        'SELECT COUNT(*) AS cnt FROM candidate_matches WHERE is_demo = 0',
      ),
      moderatorReviewedClaims: scalar(
        `SELECT COUNT(*) AS cnt FROM verification_sessions vs
         JOIN reports lr ON lr.id = vs.lost_report_id
         WHERE vs.reviewed_at IS NOT NULL AND lr.is_demo = 0`,
      ),
      verifiedClaims: scalar(
        `SELECT COUNT(*) AS cnt FROM verification_sessions vs
         JOIN reports lr ON lr.id = vs.lost_report_id
         WHERE vs.status = 'verified' AND lr.is_demo = 0`,
      ),
      completedRecoveries: scalar(
        `SELECT COUNT(*) AS cnt FROM handovers h
         JOIN verification_sessions vs ON vs.id = h.verification_session_id
         JOIN reports lr ON lr.id = vs.lost_report_id
         WHERE h.status = 'completed' AND lr.is_demo = 0`,
      ),
      cancelledRecoveries: scalar(
        `SELECT COUNT(*) AS cnt FROM handovers h
         JOIN verification_sessions vs ON vs.id = h.verification_session_id
         JOIN reports lr ON lr.id = vs.lost_report_id
         WHERE h.status = 'cancelled' AND lr.is_demo = 0`,
      ),
      disputedRecoveries: scalar(
        `SELECT COUNT(*) AS cnt FROM handovers h
         JOIN verification_sessions vs ON vs.id = h.verification_session_id
         JOIN reports lr ON lr.id = vs.lost_report_id
         WHERE h.status = 'disputed' AND lr.is_demo = 0`,
      ),
      failedInvestigations: scalar(
        `SELECT COUNT(*) AS cnt FROM investigation_runs ir
         JOIN reports r ON r.id = ir.subject_report_id
         WHERE ir.state = 'failed' AND r.is_demo = 0`,
      ),
      medianSecondsToMatch: medianOf(matchDurations.map((d) => d.delta_sec)),
      medianHoursToRecovery: medianOf(recoveryDurations.map((d) => d.delta_hours)),
    });
  });

  return router;
}
