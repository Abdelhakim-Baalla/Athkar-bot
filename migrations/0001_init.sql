-- One row per reminder target: a Discord server ("g:<guild_id>") or a user ("u:<user_id>").
-- A user row also stores that user's personal preferences (language, city…).
CREATE TABLE subs (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('guild', 'user')),
  channel_id    TEXT,                 -- where reminders go (guild channel or DM); NULL = reminders off
  role_id       TEXT,                 -- optional role to mention in guild reminders
  lang          TEXT,                 -- content language (ISO code), NULL = auto
  city          TEXT,
  country       TEXT,                 -- ISO 3166-1 alpha-2, picks the prayer calculation method
  lat           REAL,
  lon           REAL,
  tz            TEXT NOT NULL DEFAULT 'UTC',
  method        TEXT,                 -- prayer calculation method override
  asr_hanafi    INTEGER NOT NULL DEFAULT 0,
  hijri_offset  INTEGER NOT NULL DEFAULT 0,
  f_morning     INTEGER NOT NULL DEFAULT 1,
  f_evening     INTEGER NOT NULL DEFAULT 1,
  f_verse       INTEGER NOT NULL DEFAULT 1,
  f_hadith      INTEGER NOT NULL DEFAULT 1,
  f_friday      INTEGER NOT NULL DEFAULT 1,
  f_fasting     INTEGER NOT NULL DEFAULT 1,
  f_prayers     INTEGER NOT NULL DEFAULT 0,
  next_run      INTEGER,              -- unix seconds of the next due reminder (NULL = nothing scheduled)
  fails         INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX subs_next_run ON subs (next_run) WHERE channel_id IS NOT NULL;

-- Idempotency for reminders: one row per (target, event, local day).
CREATE TABLE sent_log (
  sub_id  TEXT NOT NULL,
  event   TEXT NOT NULL,
  day     TEXT NOT NULL,
  sent_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (sub_id, event, day)
);

-- Completed wirds (morning/evening athkar, etc.) for private streaks.
CREATE TABLE completions (
  user_id TEXT NOT NULL,
  wird    TEXT NOT NULL,
  day     TEXT NOT NULL,
  at      INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, wird, day)
);

-- Collective tasbih messages.
CREATE TABLE tasbih (
  id         TEXT PRIMARY KEY,        -- interaction id that created it
  guild_id   TEXT,
  phrase     TEXT NOT NULL,
  goal       INTEGER NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE tasbih_users (
  tasbih_id TEXT NOT NULL,
  user_id   TEXT NOT NULL,
  count     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tasbih_id, user_id)
);
-- Lifetime private tasbih total per user.
CREATE TABLE user_stats (
  user_id      TEXT PRIMARY KEY,
  tasbih_total INTEGER NOT NULL DEFAULT 0,
  juz_read     INTEGER NOT NULL DEFAULT 0
);

-- Server khatma (collective Quran completion), 30 parts.
CREATE TABLE khatma (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  started_by  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'ended')),
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  finished_at INTEGER
);
CREATE UNIQUE INDEX khatma_one_active ON khatma (guild_id) WHERE status = 'active';
CREATE TABLE khatma_parts (
  khatma_id INTEGER NOT NULL REFERENCES khatma (id),
  juz       INTEGER NOT NULL CHECK (juz BETWEEN 1 AND 30),
  user_id   TEXT NOT NULL,
  done      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (khatma_id, juz)
);
