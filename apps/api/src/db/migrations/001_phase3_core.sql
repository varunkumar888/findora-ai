CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'moderator')),
  campus_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  report_type TEXT NOT NULL CHECK (report_type IN ('lost', 'found')),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  color TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  distinguishing_features_json TEXT NOT NULL DEFAULT '[]',
  event_at TEXT NOT NULL,
  campus_zone_id TEXT NOT NULL,
  location_detail_redacted TEXT NOT NULL,
  custody_status TEXT,
  handover_preference TEXT,
  contact_preference TEXT NOT NULL DEFAULT 'in_app_only',
  status TEXT NOT NULL CHECK (
    status IN (
      'active',
      'investigating',
      'match_found',
      'verification_pending',
      'verified',
      'recovered',
      'flagged',
      'archived'
    )
  ) DEFAULT 'active',
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS report_images (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  uploader_id TEXT NOT NULL REFERENCES users(id),
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  sha256 TEXT NOT NULL,
  is_private_evidence INTEGER NOT NULL DEFAULT 0 CHECK (is_private_evidence IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS private_item_clues (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  clue_prompt TEXT NOT NULL,
  answer_hash TEXT NOT NULL,
  keywords_hmac_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS verification_sessions (
  id TEXT PRIMARY KEY,
  lost_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  found_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  claimant_id TEXT NOT NULL REFERENCES users(id),
  item_title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'in_progress', 'verified', 'rejected', 'escalated')
  ) DEFAULT 'pending',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts > 0 AND max_attempts <= 3),
  escalation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS verification_attempts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES verification_sessions(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL,
  passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
  evaluator_notes TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_path TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  dedup_key TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS handovers (
  id TEXT PRIMARY KEY,
  verification_session_id TEXT NOT NULL UNIQUE REFERENCES verification_sessions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  finder_id TEXT NOT NULL REFERENCES users(id),
  item_title TEXT NOT NULL,
  campus_safe_spot TEXT NOT NULL,
  scheduled_window TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('awaiting_verification', 'scheduled', 'completed', 'disputed')
  ) DEFAULT 'awaiting_verification',
  owner_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (owner_confirmed IN (0, 1)),
  finder_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (finder_confirmed IN (0, 1)),
  contact_consent_owner INTEGER NOT NULL DEFAULT 0 CHECK (contact_consent_owner IN (0, 1)),
  contact_consent_finder INTEGER NOT NULL DEFAULT 0 CHECK (contact_consent_finder IN (0, 1)),
  dispute_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS moderation_cases (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('report', 'verification', 'handover')),
  target_id TEXT NOT NULL,
  reported_by_id TEXT REFERENCES users(id),
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  status TEXT NOT NULL CHECK (status IN ('open', 'investigating', 'resolved', 'dismissed')) DEFAULT 'open',
  assigned_moderator_id TEXT REFERENCES users(id),
  resolution_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT NOT NULL DEFAULT 'unknown',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON auth_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_reports_type_status ON reports(report_type, status, deleted_at);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON reports(reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_zone ON reports(campus_zone_id);
CREATE INDEX IF NOT EXISTS idx_report_images_report ON report_images(report_id);
CREATE INDEX IF NOT EXISTS idx_verification_claimant ON verification_sessions(claimant_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_moderation_status ON moderation_cases(status);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
