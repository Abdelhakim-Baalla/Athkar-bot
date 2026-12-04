import { prayerTimes, SALAH, type PrayerName } from "../content/prayer.ts";
import { addDays, hijriDate, localParts, zonedTime } from "../content/time.ts";
import type { Feature, Sub } from "../storage/db.ts";

/**
 * Pure reminder planning: which events a target gets on a given day and when.
 * No I/O, so the landing page bundles this same code to show a city's schedule.
 */

export const WINDOW_SECONDS = 15 * 60; // a reminder may go out up to 15 min late, never twice
const MIN = 60;

export type FastReason = "monday" | "thursday" | "white" | "arafah" | "tasua" | "ashura";
export interface PlannedEvent {
  event: string; // unique per day: morning, evening, verse, hadith, friday, friday_asr, fast, prayer_<name>
  feature: Feature;
  at: number; // unix seconds
  day: string; // local YYYY-MM-DD the event belongs to
  prayer?: Exclude<PrayerName, "sunrise">;
  fast?: FastReason[];
  hijriMonth?: number;
}

const ymd = (d: { year: number; month: number; day: number }) =>
  `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

/**
 * Why tomorrow is a Sunnah fast (if it is). Skips days on which fasting is
 * not allowed (Eid al-Fitr, Eid al-Adha and the days of Tashreeq) and the
 * weekly fasts during Ramadan.
 */
export function fastingReasons(tomorrowWeekday: number, hijriTomorrow: { day: number; month: number }): FastReason[] {
  const { day, month } = hijriTomorrow;
  const forbidden = (month === 10 && day === 1) || (month === 12 && day >= 10 && day <= 13);
  if (forbidden) return [];
  const reasons: FastReason[] = [];
  if (month === 12 && day === 9) reasons.push("arafah");
  if (month === 1 && day === 9) reasons.push("tasua");
  if (month === 1 && day === 10) reasons.push("ashura");
  if (day === 13 && month !== 12 && month !== 9) reasons.push("white");
  if (month !== 9) {
    if (tomorrowWeekday === 1) reasons.push("monday");
    if (tomorrowWeekday === 4) reasons.push("thursday");
  }
  return reasons;
}

/** Every reminder this target should get on one local civil day. */
export function planDay(sub: Sub, date: { year: number; month: number; day: number; weekday: number }): PlannedEvent[] {
  const tz = sub.tz || "UTC";
  const day = ymd(date);
  const at = (h: number, m = 0) => Math.floor(zonedTime(date.year, date.month, date.day, h, m, tz).getTime() / 1000);
  const hasCoords = sub.lat != null && sub.lon != null;
  const times = hasCoords
    ? prayerTimes(sub.lat!, sub.lon!, date, { country: sub.country, method: sub.method, hanafi: !!sub.asr_hanafi })
        .times
    : null;
  const pt = (p: PrayerName, plusMin = 0) => Math.floor(times![p].getTime() / 1000) + plusMin * MIN;

  const events: PlannedEvent[] = [];
  const add = (e: Omit<PlannedEvent, "day">) => events.push({ ...e, day });

  if (sub.f_morning) add({ event: "morning", feature: "morning", at: times ? pt("fajr", 20) : at(6) });
  if (sub.f_evening) add({ event: "evening", feature: "evening", at: times ? pt("asr", 20) : at(17) });
  if (sub.f_verse) add({ event: "verse", feature: "verse", at: at(10) });
  if (sub.f_hadith) add({ event: "hadith", feature: "hadith", at: at(21) });
  if (sub.f_friday && date.weekday === 5) {
    add({ event: "friday", feature: "friday", at: at(8) });
    // The last hour before Maghrib on Friday.
    if (times) add({ event: "friday_asr", feature: "friday", at: Math.max(pt("asr"), pt("maghrib", -60)) });
  }
  if (sub.f_fasting) {
    const tomorrow = addDays(date.year, date.month, date.day, 1);
    const hijri = hijriDate(tomorrow.year, tomorrow.month, tomorrow.day, sub.hijri_offset ?? 0, "en");
    const fast = fastingReasons(tomorrow.weekday, hijri);
    if (fast.length)
      add({ event: "fast", feature: "fasting", at: times ? pt("isha") : at(20), fast, hijriMonth: hijri.month });
  }
  if (sub.f_prayers && times) {
    for (const p of SALAH) add({ event: `prayer_${p}`, feature: "prayers", at: pt(p), prayer: p });
  }
  return events.sort((a, b) => a.at - b.at);
}

/** Today's and tomorrow's events in the target's timezone. */
export function planWindow(sub: Sub, now: Date): PlannedEvent[] {
  const lp = localParts(now, sub.tz || "UTC");
  const today = { year: lp.year, month: lp.month, day: lp.day, weekday: lp.weekday };
  const tomorrow = addDays(lp.year, lp.month, lp.day, 1);
  const yesterday = addDays(lp.year, lp.month, lp.day, -1);
  // Yesterday is included so a late-evening event still inside its window isn't lost across midnight.
  return [...planDay(sub, yesterday), ...planDay(sub, today), ...planDay(sub, tomorrow)];
}

export const dueEvents = (events: PlannedEvent[], nowSec: number) =>
  events.filter((e) => e.at <= nowSec && nowSec < e.at + WINDOW_SECONDS);

export function nextRunAfter(events: PlannedEvent[], nowSec: number): number | null {
  let best: number | null = null;
  for (const e of events) if (e.at > nowSec && (best === null || e.at < best)) best = e.at;
  return best;
}

export function computeNextRun(sub: Sub, now = new Date()): number | null {
  if (!sub.channel_id) return null;
  return nextRunAfter(planWindow(sub, now), Math.floor(now.getTime() / 1000));
}
