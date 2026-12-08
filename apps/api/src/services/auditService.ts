import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { UserRole } from '@findora/shared';

export interface AuditInput {
  actorId: string | null;
  actorRole: UserRole | 'system' | 'anonymous';
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

export function writeAuditLog(db: DatabaseSync, input: AuditInput): string {
  const id = `AUD-${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_role, action, resource_type, resource_id, metadata_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.actorId,
    input.actorRole,
    input.action,
    input.resourceType,
    input.resourceId,
    JSON.stringify(input.metadata ?? {}),
    input.ipAddress ?? 'unknown',
  );
  return id;
}
