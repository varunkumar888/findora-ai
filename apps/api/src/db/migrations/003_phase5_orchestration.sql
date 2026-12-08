-- pragma:disable-fk
-- Rebuild investigation_runs with full Phase 5 orchestration lifecycle, idempotency, retry & cancellation fields
CREATE TABLE investigation_runs_v5 (
  id TEXT PRIMARY KEY,
  subject_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  lost_report_id TEXT,
  found_report_id TEXT,
  idempotency_key TEXT UNIQUE,
  state TEXT NOT NULL CHECK (
    state IN (
      'queued',
      'validating',
      'analyzing',
      'retrieving_candidates',
      'ranking',
      'assembling_evidence',
      'completed',
      'completed_with_warnings',
      'failed',
      'cancelled'
    )
  ) DEFAULT 'queued',
  current_stage TEXT NOT NULL DEFAULT 'request_received',
  processing_mode TEXT NOT NULL CHECK (processing_mode IN ('deterministic-local', 'gemini-hybrid')) DEFAULT 'deterministic-local',
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 3,
  cancel_requested INTEGER NOT NULL DEFAULT 0 CHECK (cancel_requested IN (0, 1)),
  error_code TEXT,
  error_message TEXT,
  warnings_json TEXT NOT NULL DEFAULT '[]',
  total_duration_ms INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  unresolved_questions_json TEXT NOT NULL DEFAULT '[]',
  result_match_ids_json TEXT NOT NULL DEFAULT '[]',
  created_by_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO investigation_runs_v5 (
  id, subject_report_id, state, current_stage, processing_mode, total_duration_ms, summary, unresolved_questions_json, created_at, started_at, completed_at, updated_at
)
SELECT
  id,
  subject_report_id,
  CASE
    WHEN status = 'error' THEN 'failed'
    ELSE 'completed'
  END,
  'investigation_completion',
  processing_mode,
  total_duration_ms,
  summary,
  unresolved_questions_json,
  created_at,
  created_at,
  completed_at,
  created_at
FROM investigation_runs;

DROP TABLE investigation_runs;
ALTER TABLE investigation_runs_v5 RENAME TO investigation_runs;

-- Rebuild investigation_stages with full status enum, attempt tracking, and timestamps
CREATE TABLE investigation_stages_v5 (
  id TEXT PRIMARY KEY,
  investigation_id TEXT NOT NULL REFERENCES investigation_runs(id) ON DELETE CASCADE,
  stage_order INTEGER NOT NULL,
  stage_key TEXT NOT NULL,
  stage_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'running', 'completed', 'skipped', 'warning', 'failed', 'cancelled')
  ) DEFAULT 'pending',
  processing_mode TEXT NOT NULL DEFAULT 'deterministic-local',
  attempt_number INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  output_json TEXT NOT NULL DEFAULT '{}',
  error_code TEXT,
  error_message TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (investigation_id, stage_key)
);

INSERT INTO investigation_stages_v5 (
  id, investigation_id, stage_order, stage_key, stage_name, status, processing_mode, duration_ms, summary, output_json, error_message, created_at, started_at, completed_at
)
SELECT
  id, investigation_id, stage_order, stage_key, stage_name, status, processing_mode, duration_ms, summary, output_json, error_message, created_at, created_at, created_at
FROM investigation_stages;

DROP TABLE investigation_stages;
ALTER TABLE investigation_stages_v5 RENAME TO investigation_stages;

CREATE TABLE IF NOT EXISTS investigation_retry_attempts (
  id TEXT PRIMARY KEY,
  investigation_id TEXT NOT NULL REFERENCES investigation_runs(id) ON DELETE CASCADE,
  stage_key TEXT NOT NULL,
  attempt_number INTEGER NOT NULL,
  delay_ms INTEGER NOT NULL DEFAULT 0,
  error_code TEXT NOT NULL,
  error_message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_inv_subject_v5 ON investigation_runs(subject_report_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_state_v5 ON investigation_runs(state);
CREATE INDEX IF NOT EXISTS idx_inv_idem_v5 ON investigation_runs(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_stages_inv_v5 ON investigation_stages(investigation_id, stage_order ASC);
CREATE INDEX IF NOT EXISTS idx_retries_inv_v5 ON investigation_retry_attempts(investigation_id, created_at ASC);
