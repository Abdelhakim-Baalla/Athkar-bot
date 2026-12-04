import { claimEvent, dueSubs, releaseEvent, upsertSub, type Sub } from "../storage/db.ts";
import { DiscordRest } from "../discord/rest.ts";
import type { Env } from "../env.ts";
import { buildReminder, ContentMemo } from "./messages.ts";
import { computeNextRun, dueEvents, nextRunAfter, planWindow, WINDOW_SECONDS } from "./plan.ts";

const MIN = 60;

export * from "./plan.ts";

/** Save settings and keep `next_run` in sync — every settings change goes through here. */
export async function updateSub(env: Env, id: string, patch: Partial<Sub>, now = new Date()): Promise<Sub> {
  const row = await upsertSub(env.DB, id, patch);
  const next = computeNextRun(row, now);
  if (next !== row.next_run) return upsertSub(env.DB, id, { next_run: next });
  return row;
}

// ---- cron runner ---------------------------------------------------------------

/** Discord errors meaning "this channel will never work": unknown channel, missing access/permissions, DMs closed. */
const FATAL_CODES = new Set([10003, 50001, 50013, 50007]);
const MAX_FAILS = 5;
/** Free-plan Workers allow 50 outbound subrequests per invocation; keep headroom. */
const SUBREQUEST_BUDGET = 40;

export interface RunReport {
  subs: number;
  sent: number;
  skipped: number;
  failed: number;
  deferred: number;
}

export async function runScheduler(env: Env, now = new Date()): Promise<RunReport> {
  const nowSec = Math.floor(now.getTime() / 1000);
  const subs = await dueSubs(env.DB, nowSec);
  const rest = new DiscordRest(env.DISCORD_TOKEN, env.DISCORD_APPLICATION_ID);
  const memo = new ContentMemo();
  const report: RunReport = { subs: subs.length, sent: 0, skipped: 0, failed: 0, deferred: 0 };

  for (const sub of subs) {
    if (memo.subrequests >= SUBREQUEST_BUDGET) {
      report.deferred++; // left due; the next minute's run picks it up (still within the window)
      continue;
    }
    const events = planWindow(sub, now);
    let fails = sub.fails;
    let channelId = sub.channel_id;
    let retry = false; // something due couldn't be sent this minute — try again next minute
    for (const ev of dueEvents(events, nowSec)) {
      if (!channelId) break;
      if (memo.subrequests >= SUBREQUEST_BUDGET) {
        retry = true;
        break;
      }
      if (!(await claimEvent(env.DB, sub.id, ev.event, ev.day))) {
        report.skipped++;
        continue;
      }
      let body;
      try {
        body = await buildReminder(sub, ev, memo);
      } catch (err) {
        // Content source down: un-claim so a later minute (still in the window) retries.
        report.failed++;
        retry = true;
        console.error("reminder build failed", sub.id, ev.event, err);
        await releaseEvent(env.DB, sub.id, ev.event, ev.day);
        continue;
      }
      memo.subrequests++;
      const res = await rest.sendMessage(channelId, body);
      if (res.ok) {
        report.sent++;
        fails = 0;
      } else {
        report.failed++;
        const code = (res.data as { code?: number } | null)?.code ?? 0;
        console.warn("reminder send failed", sub.id, ev.event, res.status, code);
        if (FATAL_CODES.has(code) || res.status === 404) fails++;
        if (fails >= MAX_FAILS) channelId = null; // stop posting into a channel we can't use
      }
    }
    const next = retry ? nowSec + MIN : nextRunAfter(events, nowSec);
    const patch: Partial<Sub> = { fails, next_run: channelId ? next : null };
    if (channelId !== sub.channel_id) patch.channel_id = channelId;
    await upsertSub(env.DB, sub.id, patch);
  }
  return report;
}
