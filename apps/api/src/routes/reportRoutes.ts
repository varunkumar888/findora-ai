import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import multer from 'multer';
import { z } from 'zod';
import {
  MAX_IMAGES_PER_REPORT,
  MAX_IMAGE_BYTES,
  reportFoundSchema,
  reportLostSchema,
  type ItemCategory,
  type PublicReportSummary,
  type ReportStatus,
} from '@findora/shared';
import type { AppConfig } from '../config.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  extractNormalizedTokenHashes,
  hmacNormalizedAnswer,
  sha256Hex,
} from '../security/crypto.js';
import { sanitizeAndValidateImage, savePrivateUpload } from '../security/uploads.js';
import { writeAuditLog } from '../services/auditService.js';
import {
  getInvestigationDetail,
  runInvestigationPipeline,
} from '../ai/investigationService.js';
import type { InvestigationOrchestrator } from '../orchestration/orchestrator.js';

const ZONE_NAMES: Record<string, string> = {
  'eng-quad': 'Engineering Quad',
  'main-lib': 'Main Library',
  'sci-commons': 'Science Commons',
  'student-union': 'Student Union',
  'arts-hall': 'Humanities & Arts',
  'north-rec': 'North Athletic Center',
};

const statusUpdateSchema = z.object({
  status: z.enum([
    'active',
    'investigating',
    'match_found',
    'verification_pending',
    'verified',
    'recovered',
    'flagged',
    'archived',
  ]),
});

interface ReportRow {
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

function hydrateReport(
  db: DatabaseSync,
  row: ReportRow,
  includePrivateImages: boolean,
): PublicReportSummary & { reporterId: string } {
  const images = db
    .prepare(
      `SELECT ri.id, ri.storage_key, ri.mime_type, ri.is_private_evidence,
              rvf.dominant_colors_json, rvf.quality_score, rvf.dhash_hex
       FROM report_images ri
       LEFT JOIN report_visual_features rvf ON rvf.image_id = ri.id
       WHERE ri.report_id = ? AND (? = 1 OR ri.is_private_evidence = 0)
       ORDER BY ri.created_at ASC`,
    )
    .all(row.id, includePrivateImages ? 1 : 0) as Array<{
    id: string;
    storage_key: string;
    mime_type: string;
    is_private_evidence: number;
    dominant_colors_json: string | null;
    quality_score: number | null;
    dhash_hex: string | null;
  }>;

  const clueRow = db
    .prepare('SELECT id FROM private_item_clues WHERE report_id = ?')
    .get(row.id);

  return {
    id: row.id,
    reporterId: row.reporter_id,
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
    campusZoneName: ZONE_NAMES[row.campus_zone_id] ?? row.campus_zone_id,
    locationRedacted: row.location_detail_redacted,
    custodyStatus: row.custody_status ?? undefined,
    handoverPreference: row.handover_preference ?? undefined,
    status: row.status,
    images: images.map((img) => ({
      id: img.id,
      url: img.storage_key.startsWith('demo:')
        ? `/demo-evidence/${img.storage_key.slice('demo:'.length)}`
        : `/api/images/${img.id}`,
      alt: `Uploaded image for ${row.title}`,
      dominantColors: img.dominant_colors_json
        ? (JSON.parse(img.dominant_colors_json) as string[])
        : [],
      qualityScore: img.quality_score ?? 1,
      phash: img.dhash_hex ?? '',
    })),
    hasPrivateClues: Boolean(clueRow),
    isDemo: row.is_demo === 1,
    createdAt: row.created_at,
  };
}

export function createReportRouter(
  db: DatabaseSync,
  config: AppConfig,
  sharedOrchestrator?: InvestigationOrchestrator,
) {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db, config);

  async function triggerReportInvestigation(reportId: string, actorId: string) {
    if (sharedOrchestrator) {
      const started = await sharedOrchestrator.startInvestigation({
        reportId,
        createdById: actorId,
        awaitCompletion: true,
      });
      const detail = getInvestigationDetail(db, started.investigationId);
      if (detail) {
        const { reporterId: _r, ...publicDetail } = detail;
        return publicDetail;
      }
    }
    return runInvestigationPipeline(db, config, reportId);
  }
  const uploadLimiter = createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: 'upload' });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  });

  router.get('/reports', (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const zone = typeof req.query.zone === 'string' ? req.query.zone : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const includeDemo = req.query.includeDemo !== 'false';
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));
    const offset = (page - 1) * limit;

    const where: string[] = ['deleted_at IS NULL'];
    const params: Array<string | number> = [];

    if (!includeDemo) {
      where.push('is_demo = 0');
    }
    if (type === 'lost' || type === 'found') {
      where.push('report_type = ?');
      params.push(type);
    }
    if (category) {
      where.push('category = ?');
      params.push(category);
    }
    if (zone) {
      where.push('campus_zone_id = ?');
      params.push(zone);
    }
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (q) {
      where.push('(lower(title) LIKE ? OR lower(description) LIKE ? OR lower(color) LIKE ?)');
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const whereSql = where.join(' AND ');
    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM reports WHERE ${whereSql}`)
      .get(...params) as { total: number };

    const rows = db
      .prepare(
        `SELECT * FROM reports WHERE ${whereSql} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset) as unknown as ReportRow[];

    const items = rows.map((row) => {
      const canSeePrivate =
        Boolean(req.authUser) &&
        (req.authUser!.id === row.reporter_id || req.authUser!.role === 'moderator');
      const hydrated = hydrateReport(db, row, canSeePrivate);
      // Strip internal reporterId from public response
      const { reporterId: _r, ...publicItem } = hydrated;
      return publicItem;
    });

    res.json({
      items,
      pagination: {
        page,
        limit,
        total: countRow.total,
        totalPages: Math.max(1, Math.ceil(countRow.total / limit)),
      },
    });
  });

  router.get('/reports/:id', (req, res) => {
    const row = db
      .prepare('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL')
      .get(String(req.params.id ?? '')) as ReportRow | undefined;
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Report not found.');
    }

    const canSeePrivate =
      Boolean(req.authUser) &&
      (req.authUser!.id === row.reporter_id || req.authUser!.role === 'moderator');
    const hydrated = hydrateReport(db, row, canSeePrivate);
    const { reporterId: _r, ...publicItem } = hydrated;
    res.json({ report: publicItem });
  });

  router.post('/reports/lost', requireAuth, async (req, res, next) => {
    try {
      const parsed = reportLostSchema.parse(req.body);
      const reportId = `RPT-L-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const zoneName = ZONE_NAMES[parsed.campusZoneId] ?? parsed.campusZoneId;
      const features = (parsed.distinguishingFeatures ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      db.exec('BEGIN;');
      try {
        db.prepare(
          `INSERT INTO reports (
            id, reporter_id, report_type, title, category, description, color, brand, model,
            distinguishing_features_json, event_at, campus_zone_id, location_detail_redacted,
            contact_preference, status, is_demo
          ) VALUES (?, ?, 'lost', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0)`,
        ).run(
          reportId,
          req.authUser!.id,
          parsed.title,
          parsed.category,
          parsed.description,
          parsed.color,
          parsed.brand ? parsed.brand : null,
          parsed.model ? parsed.model : null,
          JSON.stringify(features),
          parsed.eventAt,
          parsed.campusZoneId,
          `${zoneName} — ${parsed.locationDetail}`,
          parsed.contactPreference,
        );

        db.prepare(
          `INSERT INTO private_item_clues (id, report_id, owner_id, clue_prompt, answer_hash, keywords_hmac_json)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          `CLUE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          reportId,
          req.authUser!.id,
          parsed.privateCluePrompt,
          hmacNormalizedAnswer(parsed.privateClueAnswer, config.hmacSecret),
          JSON.stringify(extractNormalizedTokenHashes(parsed.privateClueAnswer, config.hmacSecret)),
        );

        writeAuditLog(db, {
          actorId: req.authUser!.id,
          actorRole: req.authUser!.role,
          action: 'CREATE_LOST_REPORT',
          resourceType: 'report',
          resourceId: reportId,
          ipAddress: req.ip,
        });

        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const investigation = await triggerReportInvestigation(reportId, req.authUser!.id);
      const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as unknown as ReportRow;
      const { reporterId: _r, ...publicItem } = hydrateReport(db, row, true);
      res.status(201).json({ report: publicItem, investigation });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reports/found', requireAuth, async (req, res, next) => {
    try {
      const parsed = reportFoundSchema.parse(req.body);
      const reportId = `RPT-F-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const zoneName = ZONE_NAMES[parsed.campusZoneId] ?? parsed.campusZoneId;

      const custodyLabels: Record<typeof parsed.custodyStatus, string> = {
        held_by_finder: 'With Finder (Verified Student)',
        library_security_desk: 'Main Library Security Desk',
        student_union_lost_found: 'Student Union Lost & Found',
        campus_safety_office: 'Campus Safety Office',
      };

      db.prepare(
        `INSERT INTO reports (
          id, reporter_id, report_type, title, category, description, color, brand,
          event_at, campus_zone_id, location_detail_redacted, custody_status, handover_preference, status, is_demo
        ) VALUES (?, ?, 'found', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0)`,
      ).run(
        reportId,
        req.authUser!.id,
        parsed.title,
        parsed.category,
        parsed.description,
        parsed.color,
        parsed.brand ? parsed.brand : null,
        parsed.eventAt,
        parsed.campusZoneId,
        `${zoneName} — Public Intake`,
        custodyLabels[parsed.custodyStatus],
        parsed.handoverPreference,
      );

      writeAuditLog(db, {
        actorId: req.authUser!.id,
        actorRole: req.authUser!.role,
        action: 'CREATE_FOUND_REPORT',
        resourceType: 'report',
        resourceId: reportId,
        ipAddress: req.ip,
      });

      const investigation = await triggerReportInvestigation(reportId, req.authUser!.id);
      const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as unknown as ReportRow;
      const { reporterId: _r, ...publicItem } = hydrateReport(db, row, true);
      res.status(201).json({ report: publicItem, investigation });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/reports/:id/status', requireAuth, (req, res) => {
    const parsed = statusUpdateSchema.parse(req.body);
    const row = db
      .prepare('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL')
      .get(String(req.params.id ?? '')) as ReportRow | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Report not found.');

    if (row.reporter_id !== req.authUser!.id && req.authUser!.role !== 'moderator') {
      throw new ApiError(403, 'FORBIDDEN', 'Only the report owner or moderator may update status.');
    }

    db.prepare("UPDATE reports SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
      parsed.status,
      row.id,
    );
    writeAuditLog(db, {
      actorId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'UPDATE_REPORT_STATUS',
      resourceType: 'report',
      resourceId: row.id,
      metadata: { from: row.status, to: parsed.status },
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(row.id) as unknown as ReportRow;
    const { reporterId: _r, ...publicItem } = hydrateReport(db, updated, true);
    res.json({ report: publicItem });
  });

  router.delete('/reports/:id', requireAuth, (req, res) => {
    const row = db
      .prepare('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL')
      .get(String(req.params.id ?? '')) as ReportRow | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Report not found.');

    if (row.reporter_id !== req.authUser!.id && req.authUser!.role !== 'moderator') {
      throw new ApiError(403, 'FORBIDDEN', 'Only the report owner or moderator may delete a report.');
    }
    if (row.status === 'recovered') {
      throw new ApiError(409, 'CONFLICT', 'Recovered reports cannot be deleted.');
    }

    db.prepare("UPDATE reports SET deleted_at = datetime('now') WHERE id = ?").run(row.id);
    writeAuditLog(db, {
      actorId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'SOFT_DELETE_REPORT',
      resourceType: 'report',
      resourceId: row.id,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  router.post(
    '/reports/:id/images',
    requireAuth,
    uploadLimiter,
    upload.single('image'),
    async (req, res, next) => {
      try {
        const report = db
          .prepare('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL')
          .get(String(req.params.id ?? '')) as ReportRow | undefined;
        if (!report) {
          throw new ApiError(404, 'NOT_FOUND', 'Report not found.');
        }
        if (report.reporter_id !== req.authUser!.id && req.authUser!.role !== 'moderator') {
          throw new ApiError(403, 'FORBIDDEN', 'Only the report owner may upload images.');
        }
        if (!req.file) {
          throw new ApiError(400, 'MISSING_FILE', 'No image file provided.');
        }

        const existingCount = db
          .prepare('SELECT COUNT(*) AS cnt FROM report_images WHERE report_id = ?')
          .get(report.id) as { cnt: number };
        if (existingCount.cnt >= MAX_IMAGES_PER_REPORT) {
          throw new ApiError(
            400,
            'MAX_IMAGES_EXCEEDED',
            `Maximum ${MAX_IMAGES_PER_REPORT} images allowed per report.`,
          );
        }

        const { cleanBuffer, mimeType, ext } = await sanitizeAndValidateImage(
          req.file.buffer,
          req.file.mimetype,
        );
        let savedFullPath: string | null = null;
        try {
          const { storageKey, fullPath } = savePrivateUpload(
            config.uploadStorageDir,
            ext,
            cleanBuffer,
          );
          savedFullPath = fullPath;
          const imageId = `IMG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          const isPrivate = req.query.private === 'true' ? 1 : 0;

          db.prepare(
            `INSERT INTO report_images (id, report_id, uploader_id, storage_key, mime_type, size_bytes, sha256, is_private_evidence)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            imageId,
            report.id,
            req.authUser!.id,
            storageKey,
            mimeType,
            cleanBuffer.length,
            sha256Hex(cleanBuffer),
            isPrivate,
          );

          if (isPrivate === 0) {
            await triggerReportInvestigation(report.id, req.authUser!.id);
          }

          res.status(201).json({
            image: {
              id: imageId,
              url: `/api/images/${imageId}`,
              mimeType,
              sizeBytes: cleanBuffer.length,
              isPrivateEvidence: isPrivate === 1,
            },
          });
        } catch (innerErr) {
          if (savedFullPath && fs.existsSync(savedFullPath)) {
            fs.rmSync(savedFullPath, { force: true });
          }
          throw innerErr;
        }
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/images/:imageId', (req, res) => {
    const img = db
      .prepare(
        `SELECT ri.*, r.reporter_id
         FROM report_images ri
         JOIN reports r ON r.id = ri.report_id
         WHERE ri.id = ? AND r.deleted_at IS NULL`,
      )
      .get(String(req.params.imageId ?? '')) as
      | {
          id: string;
          storage_key: string;
          mime_type: string;
          is_private_evidence: number;
          uploader_id: string;
          reporter_id: string;
        }
      | undefined;

    if (!img) {
      throw new ApiError(404, 'NOT_FOUND', 'Image not found.');
    }

    if (img.is_private_evidence === 1) {
      if (!req.authUser) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required for private evidence.');
      }
      const allowed =
        req.authUser.id === img.uploader_id ||
        req.authUser.id === img.reporter_id ||
        req.authUser.role === 'moderator';
      if (!allowed) {
        throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this private evidence.');
      }
    }

    const storageRoot = path.resolve(config.uploadStorageDir);
    const fullPath = path.resolve(storageRoot, img.storage_key);
    if (!fullPath.startsWith(storageRoot + path.sep) || !fs.existsSync(fullPath)) {
      throw new ApiError(404, 'NOT_FOUND', 'Stored image payload missing.');
    }

    res.setHeader('Content-Type', img.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(fullPath);
  });

  return router;
}
