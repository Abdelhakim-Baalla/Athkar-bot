import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prayerTimes } from "../src/content/prayer.ts";
import { zonedTime } from "../src/content/time.ts";
import { getSub, pruneSentLog, upsertSub, type Sub } from "../src/storage/db.ts";
import {
  dueEvents,
  fastingReasons,
  nextRunAfter,
  planDay,
  runScheduler,
  updateSub,
} from "../src/reminders/scheduler.ts";
import { mockFetch } from "./helpers.ts";

const CASA = { city: "Casablanca", country: "MA", lat: 33.5731, lon: -7.5898, tz: "Africa/Casablanca" };
const FRIDAY = { year: 2026, month: 12, day: 4, weekday: 5 };
const sec = (d: Date) => Math.floor(d.getTime() / 1000);

const baseSub = (patch: Partial<Sub> = {}): Sub => ({
  id: "g:1",
  kind: "guild",
  channel_id: "chan-1",
  role_id: null,
  lang: "en",
  method: null,
  asr_hanafi: 0,
  hijri_offset: 0,
  f_morning: 1,
  f_evening: 1,
  f_verse: 1,
  f_hadith: 1,
  f_friday: 1,
  f_fasting: 1,
  f_prayers: 0,
  next_run: null,
  fails: 0,
  city: null,
  country: null,
  lat: null,
  lon: null,
  tz: "UTC",
  ...patch,
});

describe("planning a day", () => {
  it("times athkar from the city's prayer times", () => {
    const events = planDay(baseSub(CASA), FRIDAY);
    const t = prayerTimes(CASA.lat, CASA.lon, FRIDAY, { country: "MA" }).times;
    const at = (e: string) => events.find((x) => x.event === e)?.at;
    expect(at("morning")).toBe(sec(t.fajr) + 20 * 60);
    expect(at("evening")).toBe(sec(t.asr) + 20 * 60);
    expect(at("verse")).toBe(sec(zonedTime(2026, 12, 4, 10, 0, CASA.tz)));
    expect(at("friday")).toBe(sec(zonedTime(2026, 12, 4, 8, 0, CASA.tz)));
    expect(at("friday_asr")).toBe(Math.max(sec(t.asr), sec(t.maghrib) - 3600));
    expect(events.every((e) => e.day === "2026-12-04")).toBe(true);
  });

  it("falls back to fixed times without a city, and adds prayer alerts only with one", () => {
    const fixed = planDay(baseSub({ f_prayers: 1 }), { year: 2026, month: 12, day: 3, weekday: 4 });
    expect(fixed.find((e) => e.event === "morning")?.at).toBe(sec(new Date("2026-12-03T06:00:00Z")));
    expect(fixed.some((e) => e.event.startsWith("prayer_"))).toBe(false);
    expect(fixed.some((e) => e.event === "friday")).toBe(false);
    const withCity = planDay(baseSub({ ...CASA, f_prayers: 1 }), FRIDAY);
    expect(withCity.filter((e) => e.event.startsWith("prayer_")).map((e) => e.event)).toEqual([
      "prayer_fajr",
      "prayer_dhuhr",
      "prayer_asr",
      "prayer_maghrib",
      "prayer_isha",
    ]);
  });

  it("only suggests Sunnah fasts on days fasting is allowed", () => {
    expect(fastingReasons(1, { day: 13, month: 5 })).toEqual(["white", "monday"]);
    expect(fastingReasons(4, { day: 10, month: 1 })).toEqual(["ashura", "thursday"]);
    expect(fastingReasons(2, { day: 9, month: 12 })).toEqual(["arafah"]);
    expect(fastingReasons(1, { day: 1, month: 10 })).toEqual([]); // Eid al-Fitr
    expect(fastingReasons(4, { day: 13, month: 12 })).toEqual([]); // day of Tashreeq
    expect(fastingReasons(1, { day: 5, month: 9 })).toEqual([]); // Ramadan: no weekly reminder
  });

  it("finds what is due now and when to wake up next", () => {
    const events = planDay(baseSub(CASA), FRIDAY);
    const morning = events.find((e) => e.event === "morning")!;
    expect(dueEvents(events, morning.at + 60).map((e) => e.event)).toEqual(["morning"]);
    expect(dueEvents(events, morning.at + 16 * 60)).toEqual([]); // window passed: never sent late
    expect(nextRunAfter(events, morning.at + 60)).toBe(events.find((e) => e.event === "friday")!.at);
  });
});

describe("cron runner", () => {
  let fetchMock: ReturnType<typeof mockFetch>;
  let discordStatus = 200;
  let discordBody: unknown = { id: "m1" };
  beforeEach(() => {
    discordStatus = 200;
    discordBody = { id: "m1" };
    fetchMock = mockFetch([
      [
        /discord\.com\/api\/v10\/channels\/.+\/messages/,
        () => new Response(JSON.stringify(discordBody), { status: discordStatus }),
      ],
      [
        /quranenc\.com\/api\/v1\/translation\/aya\//,
        (url) => ({
          result: {
            sura: url.split("/").at(-2),
            aya: url.split("/").at(-1),
            arabic_text: "ARABIC",
            translation: "TRANSLATION",
            footnotes: "",
          },
        }),
      ],
      [
        /quranenc\.com\/api\/v1\/translations\/list/,
        () => ({
          translations: [
            { key: "english_rwwad", title: "English - Rowwad", version: "1.0.21", language_iso_code: "en" },
          ],
        }),
      ],
    ]);
  });
  afterEach(() => vi.restoreAllMocks());

  async function seed(id: string, patch: Partial<Sub>) {
    const now = new Date("2026-12-04T00:00:00Z");
    return updateSub(env, id, { channel_id: "chan-1", lang: "en", ...CASA, ...patch }, now);
  }

  it("sends a due reminder exactly once and schedules the next one", async () => {
    const sub = await seed("g:run1", { f_verse: 0, f_hadith: 0 });
    const morning = planDay(sub, FRIDAY).find((e) => e.event === "morning")!;
    expect(sub.next_run).toBe(morning.at);

    const now = new Date((morning.at + 60) * 1000);
    const r1 = await runScheduler(env, now);
    expect(r1).toMatchObject({ subs: 1, sent: 1, failed: 0 });
    const post = fetchMock.calls.find((c) => c.url.includes("/channels/chan-1/messages"))!;
    expect(post.body.components[0].components[0].custom_id).toBe("ath:start:morning:0:0:0:en");
    expect(post.body.allowed_mentions).toEqual({ parse: [] });

    const after = (await getSub(env.DB, "g:run1"))!;
    expect(after.next_run).toBe(planDay(sub, FRIDAY).find((e) => e.event === "friday")!.at);

    // Running again in the same minute does nothing (not due + idempotent claim).
    const r2 = await runScheduler(env, now);
    expect(r2.sent).toBe(0);
    await upsertSub(env.DB, "g:run1", { next_run: morning.at });
    const r3 = await runScheduler(env, now);
    expect(r3).toMatchObject({ sent: 0, skipped: 1 });
  });

  it("mentions the configured role, and only that role", async () => {
    const sub = await seed("g:role", { role_id: "role-7", f_verse: 0, f_hadith: 0 });
    const morning = planDay(sub, FRIDAY).find((e) => e.event === "morning")!;
    await runScheduler(env, new Date((morning.at + 30) * 1000));
    const post = fetchMock.calls.find((c) => c.url.includes("/messages"))!;
    expect(post.body.content).toBe("<@&role-7>");
    expect(post.body.allowed_mentions).toEqual({ parse: [], roles: ["role-7"] });
  });

  it("posts the verse of the day with the QuranEnc translation version", async () => {
    const sub = await seed("g:verse", { f_morning: 0 });
    const verse = planDay(sub, FRIDAY).find((e) => e.event === "verse")!;
    await upsertSub(env.DB, "g:verse", { next_run: verse.at });
    const r = await runScheduler(env, new Date((verse.at + 60) * 1000));
    expect(r.sent).toBe(1);
    const post = fetchMock.calls.find((c) => c.url.includes("/messages"))!;
    expect(post.body.embeds[0].footer.text).toBe("QuranEnc.com — English - Rowwad · v1.0.21");
    expect(post.body.embeds[0].author.name).toContain("Verse of the day");
  });

  it("retries next minute when a content source is down", async () => {
    fetchMock.spy.mockImplementation(async () => new Response("down", { status: 500 }));
    const sub = await seed("g:down", { f_morning: 0 });
    const verse = planDay(sub, FRIDAY).find((e) => e.event === "verse")!;
    await upsertSub(env.DB, "g:down", { next_run: verse.at });
    const now = new Date((verse.at + 60) * 1000);
    const r = await runScheduler(env, now);
    expect(r).toMatchObject({ sent: 0, failed: 1 });
    expect((await getSub(env.DB, "g:down"))!.next_run).toBe(sec(now) + 60);
    const claimed = await env.DB.prepare("SELECT COUNT(*) AS n FROM sent_log WHERE sub_id = 'g:down'").first("n");
    expect(claimed).toBe(0);
  });

  it("stops posting into a channel it has lost access to", async () => {
    discordStatus = 403;
    discordBody = { code: 50013, message: "Missing Permissions" };
    const sub = await seed("g:lost", { fails: 4, f_verse: 0, f_hadith: 0 });
    const morning = planDay(sub, FRIDAY).find((e) => e.event === "morning")!;
    const r = await runScheduler(env, new Date((morning.at + 60) * 1000));
    expect(r.failed).toBe(1);
    const after = (await getSub(env.DB, "g:lost"))!;
    expect(after.channel_id).toBeNull();
    expect(after.next_run).toBeNull();
  });
});

describe("delivery log", () => {
  it("keeps the last three days and drops older rows", async () => {
    const now = Math.floor(Date.now() / 1000);
    const ins = env.DB.prepare("INSERT INTO sent_log (sub_id, event, day, sent_at) VALUES ('g:prune', ?, ?, ?)");
    await env.DB.batch([ins.bind("morning", "old", now - 4 * 86400), ins.bind("morning", "recent", now - 86400)]);
    expect(await pruneSentLog(env.DB, now)).toBeGreaterThanOrEqual(1);
    const left = await env.DB.prepare("SELECT day FROM sent_log WHERE sub_id = 'g:prune'").all<{ day: string }>();
    expect(left.results.map((r) => r.day)).toEqual(["recent"]);
  });
});
