import data from "../data/hisn.json" with { type: "json" };
import type { Key } from "../i18n/strings.ts";
import { normalize } from "./text.ts";

export interface HisnItem {
  id: number;
  ar: string;
  translit: string;
  en: string;
  repeat: number;
  audio: string;
}
export interface HisnChapter {
  id: number;
  title: { ar: string; en: string };
  audio: string;
  items: HisnItem[];
}

export const HISN = data as { source: { name: string; url: string }; chapters: HisnChapter[] };
const byId = new Map(HISN.chapters.map((c) => [c.id, c]));

/** The daily wirds with their own command choice, emoji and title key. */
export const WIRDS = {
  morning: { chapter: 27, emoji: "☀️", title: "wird_morning", color: 0xf2a65a },
  evening: { chapter: 27, emoji: "🌙", title: "wird_evening", color: 0x3b4a8c },
  sleep: { chapter: 28, emoji: "🛏️", title: "wird_sleep", color: 0x2c3e66 },
  waking: { chapter: 1, emoji: "🌅", title: "wird_waking", color: 0xe9a03b },
  prayer: { chapter: 25, emoji: "🕌", title: "wird_prayer", color: 0x1f8a70 },
} as const satisfies Record<string, { chapter: number; emoji: string; title: Key; color: number }>;

export type DailyWird = keyof typeof WIRDS;
/** A wird is one of the daily ones, or any Hisn chapter as `c<id>`. */
export type WirdKey = DailyWird | `c${number}`;

export const isDailyWird = (k: string): k is DailyWird => Object.hasOwn(WIRDS, k);

export function chapterById(id: number): HisnChapter | undefined {
  return byId.get(id);
}

export function wirdChapter(key: string): HisnChapter | undefined {
  if (isDailyWird(key)) return byId.get(WIRDS[key].chapter);
  const m = /^c(\d+)$/.exec(key);
  return m ? byId.get(Number(m[1])) : undefined;
}

export function isWirdKey(key: string): key is WirdKey {
  return wirdChapter(key) !== undefined;
}

/**
 * A chapter's title for an interface language. Hisn al-Muslim has Arabic and English titles; the
 * English ones start in lower case, and other languages get the Arabic title alongside.
 */
export function chapterTitle(c: HisnChapter, ui: string): string {
  const en = c.title.en ? c.title.en.charAt(0).toUpperCase() + c.title.en.slice(1) : "";
  if (ui === "ar" || !en) return c.title.ar;
  return ui === "en" ? en : `${en} · ${c.title.ar}`;
}

/** Autocomplete over the 132 Hisn al-Muslim chapter titles (Arabic + English). */
export function searchChapters(query: string, limit = 25): HisnChapter[] {
  const q = normalize(query);
  if (!q) return HISN.chapters.slice(0, limit);
  const words = q.split(" ");
  const scored: { c: HisnChapter; score: number }[] = [];
  for (const c of HISN.chapters) {
    const hay = normalize(`${c.title.ar} ${c.title.en}`);
    if (!words.every((w) => hay.includes(w))) continue;
    const score = (hay.startsWith(q) ? 0 : 1) + hay.length / 1000;
    scored.push({ c, score });
  }
  return scored
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((s) => s.c);
}

/** A short dhikr from a chapter to feature in a reminder, rotating by day. */
export function featuredItem(chapter: HisnChapter, dayNumber: number): HisnItem {
  const short = chapter.items.filter((i) => i.ar.length <= 450);
  const pool = short.length ? short : chapter.items;
  return pool[((dayNumber % pool.length) + pool.length) % pool.length]!;
}
