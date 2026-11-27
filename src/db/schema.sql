-- Core schema for GigPulse SQLite Storage Layer

CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  track TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  description TEXT NOT NULL,
  compensation TEXT NOT NULL,
  url TEXT NOT NULL,
  apply_method TEXT NOT NULL,
  posted_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  metadata TEXT,
  UNIQUE(source_id, platform)
);

CREATE TABLE IF NOT EXISTS evaluations (
  opportunity_id TEXT PRIMARY KEY,
  score REAL NOT NULL,
  fit_reason TEXT NOT NULL,
  proposal_text TEXT NOT NULL,
  screening_answers TEXT,
  status TEXT NOT NULL DEFAULT 'DISCOVERED',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  notes TEXT,
  FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_profile (
  id TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quota_tracking (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  month_year TEXT NOT NULL,
  bids_used INTEGER NOT NULL DEFAULT 0,
  monthly_limit INTEGER NOT NULL,
  UNIQUE(platform, month_year)
);

CREATE TABLE IF NOT EXISTS daily_outreach (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  outreach_date TEXT UNIQUE NOT NULL,
  emails_sent INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_opportunities_platform ON opportunities(platform);
CREATE INDEX IF NOT EXISTS idx_opportunities_track ON opportunities(track);
CREATE INDEX IF NOT EXISTS idx_opportunities_posted_at ON opportunities(posted_at DESC);
CREATE INDEX IF NOT EXISTS idx_evaluations_status ON evaluations(status);
CREATE INDEX IF NOT EXISTS idx_quota_platform_month ON quota_tracking(platform, month_year);
CREATE INDEX IF NOT EXISTS idx_daily_outreach_date ON daily_outreach(outreach_date);
