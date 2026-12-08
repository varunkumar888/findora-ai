import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NotificationType } from '@findora/shared';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  linkPath: string;
  dedupKey?: string | null;
  relatedReportId?: string | null;
  relatedInvestigationId?: string | null;
  isDemo?: boolean;
}

/**
 * Inserts a persistent user notification while enforcing per-user deduplication
 * via `dedup_key` (protected by a SQLite UNIQUE partial index).
 * Never stores private clues or secret answers.
 */
export function createNotification(
  db: DatabaseSync,
  input: CreateNotificationInput,
): { created: boolean; id: string } {
  if (input.dedupKey) {
    const existing = db
      .prepare('SELECT id FROM notifications WHERE user_id = ? AND dedup_key = ?')
      .get(input.userId, input.dedupKey) as { id: string } | undefined;
    if (existing) {
      return { created: false, id: existing.id };
    }
  }

  const id = `NOTIF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const res = db
    .prepare(
      `INSERT OR IGNORE INTO notifications (
        id, user_id, type, title, body, link_path, dedup_key,
        related_report_id, related_investigation_id, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.userId,
      input.type,
      input.title,
      input.body,
      input.linkPath,
      input.dedupKey ?? null,
      input.relatedReportId ?? null,
      input.relatedInvestigationId ?? null,
      input.isDemo ? 1 : 0,
    );

  return { created: res.changes > 0, id };
}

export function notifyActiveModerators(
  db: DatabaseSync,
  input: Omit<CreateNotificationInput, 'userId'>,
): void {
  const mods = db
    .prepare("SELECT id FROM users WHERE role = 'moderator' AND deleted_at IS NULL")
    .all() as Array<{ id: string }>;

  for (const mod of mods) {
    createNotification(db, {
      ...input,
      userId: mod.id,
      dedupKey: input.dedupKey ? `${input.dedupKey}:${mod.id}` : undefined,
    });
  }
}
