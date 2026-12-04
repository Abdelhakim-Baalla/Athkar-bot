export interface Sub {
  id: string;
  kind: "guild" | "user";
  channel_id: string | null;
  role_id: string | null;
  lang: string | null;
  city: string | null;
  country: string | null;
  lat: number | null;
  lon: number | null;
  tz: string;
  method: string | null;
  asr_hanafi: number;
  hijri_offset: number;
  f_morning: number;
  f_evening: number;
  f_verse: number;
  f_hadith: number;
  f_friday: number;
  f_fasting: number;
  f_prayers: number;
  next_run: number | null;
  fails: number;
}

export const FEATURES = ["morning", "evening", "verse", "hadith", "friday", "fasting", "prayers"] as const;
export type Feature = (typeof FEATURES)[number];
export const featureColumn = (f: Feature) => `f_${f}` as const;

export const guildSubId = (guildId: string) => `g:${guildId}`;
export const userSubId = (userId: string) => `u:${userId}`;

const EDITABLE = new Set<string>([
  "channel_id",
  "role_id",
  "lang",
  "city",
  "country",
  "lat",
  "lon",
  "tz",
  "method",
  "asr_hanafi",
  "hijri_offset",
  ...FEATURES.map(featureColumn),
  "next_run",
  "fails",
]);

export async function getSubs(db: D1Database, ids: string[]): Promise<Map<string, Sub>> {
  if (!ids.length) return new Map();
  const { results } = await db
    .prepare(`SELECT * FROM subs WHERE id IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids)
    .all<Sub>();
  return new Map(results.map((r) => [r.id, r]));
}

export async function getSub(db: D1Database, id: string): Promise<Sub | null> {
  return db.prepare("SELECT * FROM subs WHERE id = ?").bind(id).first<Sub>();
}

/** Insert-or-update a subscription row with the given columns; returns the fresh row. */
export async function upsertSub(db: D1Database, id: string, patch: Partial<Sub>): Promise<Sub> {
  const cols = Object.keys(patch).filter((k) => EDITABLE.has(k));
  const kind = id.startsWith("g:") ? "guild" : "user";
  const values = cols.map((c) => (patch as Record<string, unknown>)[c] ?? null);
  const insertCols = ["id", "kind", ...cols];
  const sql =
    `INSERT INTO subs (${insertCols.join(",")}) VALUES (${insertCols.map(() => "?").join(",")}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${[...cols.map((c) => `${c}=excluded.${c}`), "updated_at=unixepoch()"].join(",")} RETURNING *`;
  const row = await db
    .prepare(sql)
    .bind(id, kind, ...values)
    .first<Sub>();
  return row!;
}

export async function dueSubs(db: D1Database, nowSec: number, limit = 200): Promise<Sub[]> {
  const { results } = await db
    .prepare(
      "SELECT * FROM subs WHERE channel_id IS NOT NULL AND next_run IS NOT NULL AND next_run <= ? ORDER BY next_run LIMIT ?",
    )
    .bind(nowSec, limit)
    .all<Sub>();
  return results;
}

/** Claim an event for a day. Returns false when it was already sent (idempotent across overlapping crons). */
export async function claimEvent(db: D1Database, subId: string, event: string, day: string): Promise<boolean> {
  const r = await db
    .prepare("INSERT INTO sent_log (sub_id, event, day) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
    .bind(subId, event, day)
    .run();
  return (r.meta.changes ?? 0) > 0;
}

export async function releaseEvent(db: D1Database, subId: string, event: string, day: string): Promise<void> {
  await db.prepare("DELETE FROM sent_log WHERE sub_id = ? AND event = ? AND day = ?").bind(subId, event, day).run();
}

// ---- completions / streaks ---------------------------------------------------

export async function recordCompletion(db: D1Database, userId: string, wird: string, day: string): Promise<void> {
  await db
    .prepare("INSERT INTO completions (user_id, wird, day) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
    .bind(userId, wird, day)
    .run();
}

export async function completionDays(db: D1Database, userId: string, wird: string, limit = 800): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT day FROM completions WHERE user_id = ? AND wird = ? ORDER BY day DESC LIMIT ?")
    .bind(userId, wird, limit)
    .all<{ day: string }>();
  return results.map((r) => r.day);
}

export async function completionSummary(db: D1Database, userId: string) {
  const { results } = await db
    .prepare("SELECT wird, COUNT(*) AS total FROM completions WHERE user_id = ? GROUP BY wird")
    .bind(userId)
    .all<{ wird: string; total: number }>();
  return results;
}

export async function userStats(db: D1Database, userId: string) {
  return (
    (await db.prepare("SELECT tasbih_total, juz_read FROM user_stats WHERE user_id = ?").bind(userId).first<{
      tasbih_total: number;
      juz_read: number;
    }>()) ?? { tasbih_total: 0, juz_read: 0 }
  );
}

/**
 * Deletes everything kept about one user (their "Delete my data" button). Unfinished khatma claims
 * are released for others; finished parts stay counted in the server's khatma, without the user's id.
 */
export async function eraseUser(db: D1Database, userId: string): Promise<void> {
  const sub = userSubId(userId);
  await db.batch([
    db.prepare("DELETE FROM subs WHERE id = ?").bind(sub),
    db.prepare("DELETE FROM sent_log WHERE sub_id = ?").bind(sub),
    db.prepare("DELETE FROM completions WHERE user_id = ?").bind(userId),
    db.prepare("DELETE FROM user_stats WHERE user_id = ?").bind(userId),
    db.prepare("DELETE FROM tasbih_users WHERE user_id = ?").bind(userId),
    db.prepare("UPDATE tasbih SET created_by = '0' WHERE created_by = ?").bind(userId),
    db.prepare("DELETE FROM khatma_parts WHERE user_id = ? AND done = 0").bind(userId),
    db.prepare("UPDATE khatma_parts SET user_id = '0' WHERE user_id = ?").bind(userId),
    db.prepare("UPDATE khatma SET started_by = '0' WHERE started_by = ?").bind(userId),
  ]);
}

/** The delivery log only guards against double posts within a day; older rows are dropped. */
export async function pruneSentLog(db: D1Database, nowSec: number, keepDays = 3): Promise<number> {
  const res = await db
    .prepare("DELETE FROM sent_log WHERE sent_at < ?")
    .bind(nowSec - keepDays * 86400)
    .run();
  return res.meta.changes ?? 0;
}
