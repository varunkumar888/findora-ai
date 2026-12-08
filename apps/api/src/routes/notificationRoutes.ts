import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';

export function createNotificationRouter(db: DatabaseSync, config: AppConfig) {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db, config);

  router.get('/', requireAuth, (req, res) => {
    const unreadOnly = req.query.unreadOnly === 'true';
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;

    const where = ['user_id = ?'];
    const params: Array<string | number> = [req.authUser!.id];

    if (unreadOnly) {
      where.push('is_read = 0');
    }
    if (type && type !== 'all') {
      where.push('type = ?');
      params.push(type);
    }

    const rows = db
      .prepare(
        `SELECT id, type, title, body, link_path, is_read, related_report_id, related_investigation_id, is_demo, created_at
         FROM notifications
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC, rowid DESC`,
      )
      .all(...params) as Array<{
      id: string;
      type: string;
      title: string;
      body: string;
      link_path: string;
      is_read: number;
      related_report_id: string | null;
      related_investigation_id: string | null;
      is_demo: number;
      created_at: string;
    }>;

    const notifications = rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      linkPath: r.link_path,
      isRead: r.is_read === 1,
      relatedReportId: r.related_report_id,
      relatedInvestigationId: r.related_investigation_id,
      isDemo: r.is_demo === 1,
      createdAt: r.created_at,
    }));

    const unreadCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.authUser!.id) as { cnt: number };

    res.json({ notifications, unreadCount: unreadCountRow.cnt });
  });

  router.patch('/:id/read', requireAuth, (req, res) => {
    const existing = db
      .prepare('SELECT id, user_id FROM notifications WHERE id = ?')
      .get(String(req.params.id ?? '')) as { id: string; user_id: string } | undefined;
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Notification not found.');
    }
    if (existing.user_id !== req.authUser!.id) {
      throw new ApiError(403, 'FORBIDDEN', 'Cannot modify another user notification.');
    }

    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(existing.id);
    res.json({ ok: true });
  });

  router.post('/read-all', requireAuth, (req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(
      req.authUser!.id,
    );
    res.json({ ok: true });
  });

  return router;
}
