-- pragma:disable-fk
-- Phase 6: End-to-End Workflow Integration (Notifications dedup, Verification review, Handover lifecycle & history)

ALTER TABLE notifications ADD COLUMN related_report_id TEXT;
ALTER TABLE notifications ADD COLUMN related_investigation_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_dedup
  ON notifications(user_id, dedup_key)
  WHERE dedup_key IS NOT NULL;

ALTER TABLE verification_sessions ADD COLUMN submission_note TEXT;
ALTER TABLE verification_sessions ADD COLUMN reviewed_by_id TEXT REFERENCES users(id);
ALTER TABLE verification_sessions ADD COLUMN review_notes TEXT;
ALTER TABLE verification_sessions ADD COLUMN reviewed_at TEXT;

CREATE TABLE handovers_v6 (
  id TEXT PRIMARY KEY,
  verification_session_id TEXT NOT NULL UNIQUE REFERENCES verification_sessions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  finder_id TEXT NOT NULL REFERENCES users(id),
  item_title TEXT NOT NULL,
  campus_safe_spot TEXT NOT NULL,
  scheduled_window TEXT NOT NULL,
  proposed_notes TEXT,
  status TEXT NOT NULL CHECK (
    status IN (
      'awaiting_verification',
      'requested',
      'scheduled',
      'awaiting_confirmation',
      'completed',
      'cancelled',
      'disputed'
    )
  ) DEFAULT 'awaiting_verification',
  owner_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (owner_confirmed IN (0, 1)),
  finder_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (finder_confirmed IN (0, 1)),
  contact_consent_owner INTEGER NOT NULL DEFAULT 0 CHECK (contact_consent_owner IN (0, 1)),
  contact_consent_finder INTEGER NOT NULL DEFAULT 0 CHECK (contact_consent_finder IN (0, 1)),
  dispute_reason TEXT,
  cancelled_by_id TEXT REFERENCES users(id),
  cancellation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO handovers_v6 (
  id, verification_session_id, owner_id, finder_id, item_title,
  campus_safe_spot, scheduled_window, status,
  owner_confirmed, finder_confirmed, contact_consent_owner, contact_consent_finder,
  dispute_reason, created_at, updated_at
)
SELECT
  id, verification_session_id, owner_id, finder_id, item_title,
  campus_safe_spot, scheduled_window, status,
  owner_confirmed, finder_confirmed, contact_consent_owner, contact_consent_finder,
  dispute_reason, created_at, updated_at
FROM handovers;

DROP TABLE handovers;
ALTER TABLE handovers_v6 RENAME TO handovers;

CREATE TABLE IF NOT EXISTS handover_events (
  id TEXT PRIMARY KEY,
  handover_id TEXT NOT NULL REFERENCES handovers(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id),
  actor_role TEXT NOT NULL,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_handover_events_handover
  ON handover_events(handover_id, created_at ASC);
