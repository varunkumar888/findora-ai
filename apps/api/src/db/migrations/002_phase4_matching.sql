CREATE TABLE IF NOT EXISTS report_visual_features (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  image_id TEXT NOT NULL UNIQUE REFERENCES report_images(id) ON DELETE CASCADE,
  dhash_hex TEXT NOT NULL,
  hsv_histogram_json TEXT NOT NULL,
  dominant_colors_json TEXT NOT NULL,
  edge_density REAL NOT NULL,
  brightness_mean REAL NOT NULL,
  quality_score REAL NOT NULL,
  analyzer_mode TEXT NOT NULL DEFAULT 'deterministic-local',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS report_text_features (
  report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
  sanitized_text TEXT NOT NULL,
  extracted_attributes_json TEXT NOT NULL,
  distinctive_tokens_json TEXT NOT NULL,
  tfidf_vector_json TEXT NOT NULL,
  injection_flags_json TEXT NOT NULL DEFAULT '[]',
  analyzer_mode TEXT NOT NULL DEFAULT 'deterministic-local',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS investigation_runs (
  id TEXT PRIMARY KEY,
  subject_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('completed', 'needs_verification', 'error')),
  processing_mode TEXT NOT NULL CHECK (processing_mode IN ('deterministic-local', 'gemini-hybrid')),
  total_duration_ms INTEGER NOT NULL,
  summary TEXT NOT NULL,
  unresolved_questions_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS investigation_stages (
  id TEXT PRIMARY KEY,
  investigation_id TEXT NOT NULL REFERENCES investigation_runs(id) ON DELETE CASCADE,
  stage_order INTEGER NOT NULL,
  stage_key TEXT NOT NULL,
  stage_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'skipped', 'warning', 'failed')),
  processing_mode TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  summary TEXT NOT NULL,
  output_json TEXT NOT NULL DEFAULT '{}',
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS candidate_matches (
  id TEXT PRIMARY KEY,
  investigation_id TEXT NOT NULL REFERENCES investigation_runs(id) ON DELETE CASCADE,
  lost_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  found_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  ranking_score REAL NOT NULL,
  confidence_level TEXT NOT NULL CHECK (confidence_level IN ('low', 'medium', 'high')),
  score_components_json TEXT NOT NULL,
  matching_attributes_json TEXT NOT NULL,
  supporting_signals_json TEXT NOT NULL,
  conflicting_signals_json TEXT NOT NULL,
  missing_evidence_json TEXT NOT NULL,
  why_ranked_high TEXT NOT NULL,
  needs_human_verification TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (lost_report_id, found_report_id)
);

CREATE INDEX IF NOT EXISTS idx_visual_report ON report_visual_features(report_id);
CREATE INDEX IF NOT EXISTS idx_inv_subject ON investigation_runs(subject_report_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stages_inv ON investigation_stages(investigation_id, stage_order ASC);
CREATE INDEX IF NOT EXISTS idx_matches_lost ON candidate_matches(lost_report_id, ranking_score DESC);
CREATE INDEX IF NOT EXISTS idx_matches_found ON candidate_matches(found_report_id, ranking_score DESC);
