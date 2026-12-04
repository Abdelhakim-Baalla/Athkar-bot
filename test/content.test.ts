import { describe, expect, it } from "vitest";
import { chapterById, chapterTitle, searchChapters } from "../src/content/hisn.ts";
import { prayerTimes } from "../src/content/prayer.ts";
import { ayahAt, JUZ_STARTS, searchSurahs, stepAyah } from "../src/content/quran.ts";
import { decodePlace, encodePlace } from "../src/content/geo.ts";
import { formatClock, hijriDate, localParts, zonedTime } from "../src/content/time.ts";
import { localeToLang, resolveLang, searchLanguages, uiLang } from "../src/i18n/languages.ts";

describe("Quran structure", () => {
  it("finds surahs by English name, Arabic name or number", () => {
    expect(searchSurahs("baqara")[0]?.n).toBe(2);
    expect(searchSurahs("البقرة")[0]?.n).toBe(2);
    expect(searchSurahs("kahf")[0]?.n).toBe(18);
    expect(searchSurahs("الكهف")[0]?.n).toBe(18);
    expect(searchSurahs("18")[0]?.n).toBe(18);
    expect(searchSurahs("ikhlas")[0]?.n).toBe(112);
  });

  it("maps global ayah indexes and steps across surah boundaries", () => {
    expect(ayahAt(0)).toEqual({ s: 1, a: 1 });
    expect(ayahAt(6235)).toEqual({ s: 114, a: 6 });
    expect(stepAyah(1, 7, 1)).toEqual({ s: 2, a: 1 });
    expect(stepAyah(2, 1, -1)).toEqual({ s: 1, a: 7 });
    expect(stepAyah(114, 6, 1)).toEqual({ s: 1, a: 1 });
  });

  it("knows where each juz' starts", () => {
    expect(JUZ_STARTS[0]).toEqual({ surah: 1, ayah: 1 });
    expect(JUZ_STARTS[1]).toEqual({ surah: 2, ayah: 142 });
    expect(JUZ_STARTS[29]).toEqual({ surah: 78, ayah: 1 });
  });
});

describe("Hisn al-Muslim search", () => {
  it("matches English and Arabic, ignoring diacritics", () => {
    expect(searchChapters("rain").some((c) => /rain/i.test(c.title.en))).toBe(true);
    expect(searchChapters("المسجد").length).toBeGreaterThan(1);
    expect(searchChapters("النوم").some((c) => c.id === 28)).toBe(true);
  });

  it("titles a chapter for each interface language", () => {
    const waking = chapterById(1)!;
    expect(chapterTitle(waking, "en")).toBe("Supplications for when you wake up");
    expect(chapterTitle(waking, "fr")).toBe("Supplications for when you wake up · أذكار الاستيقاظ من النوم");
    expect(chapterTitle(waking, "ar")).toBe("أذكار الاستيقاظ من النوم");
  });
});

describe("time and calendars", () => {
  it("converts wall-clock times in a timezone to UTC, across DST", () => {
    expect(zonedTime(2026, 12, 4, 10, 0, "Asia/Riyadh").toISOString()).toBe("2026-12-04T07:00:00.000Z");
    // Morocco follows whatever the tz database says (it changed in 2026) — we never hardcode offsets.
    const casa = zonedTime(2026, 12, 4, 10, 0, "Africa/Casablanca");
    expect(localParts(casa, "Africa/Casablanca")).toMatchObject({ hour: 10, minute: 0, day: 4 });
    expect(zonedTime(2026, 7, 1, 12, 0, "America/New_York").toISOString()).toBe("2026-07-01T16:00:00.000Z");
    expect(zonedTime(2026, 1, 15, 12, 0, "America/New_York").toISOString()).toBe("2026-01-15T17:00:00.000Z");
    expect(localParts(new Date("2026-12-04T23:30:00Z"), "Asia/Riyadh")).toMatchObject({ day: 5, hour: 2, weekday: 6 });
  });

  it("gives the Umm al-Qura Hijri date, with a local adjustment", () => {
    expect(hijriDate(2025, 3, 1, 0, "en")).toMatchObject({ day: 1, month: 9, year: 1446 });
    expect(hijriDate(2025, 3, 1, -1, "en")).toMatchObject({ month: 8 });
    expect(hijriDate(2025, 3, 1, 0, "ar").monthName).toContain("رمضان");
  });

  it("computes Casablanca prayer times like the Moroccan ministry convention", () => {
    const { method, times } = prayerTimes(33.5731, -7.5898, { year: 2026, month: 12, day: 4 }, { country: "MA" });
    expect(method).toBe("morocco");
    const tz = "Africa/Casablanca";
    // Reference: Aladhan method 21 (Morocco) for the same day — 05:46 07:19 12:26 15:04 17:27 18:45
    expect(formatClock(times.fajr, tz)).toBe("05:46");
    expect(formatClock(times.sunrise, tz)).toBe("07:19");
    expect(formatClock(times.dhuhr, tz)).toBe("12:26");
    expect(["15:03", "15:04"]).toContain(formatClock(times.asr, tz));
    expect(formatClock(times.maghrib, tz)).toBe("17:27");
    expect(formatClock(times.isha, tz)).toBe("18:45");
  });
});

describe("languages", () => {
  it("resolves user > server > Discord locale", () => {
    expect(resolveLang("ar", "fr", "en-US")).toBe("ar");
    expect(resolveLang(null, "fr", "en-US")).toBe("fr");
    expect(resolveLang(null, null, "es-ES")).toBe("es");
    expect(resolveLang(null, null, "xx")).toBe("en");
    expect(localeToLang("pt-BR")).toBe("pt");
    expect(uiLang("id")).toBe("en");
    expect(searchLanguages("fran")[0]?.code).toBe("fr");
  });

  it("round-trips an autocompleted place through the option value", () => {
    const p = { name: "Casablanca", cc: "MA", lat: 33.5731, lon: -7.5898, tz: "Africa/Casablanca" };
    const v = encodePlace(p);
    expect(v.length).toBeLessThanOrEqual(100);
    expect(decodePlace(v)).toEqual(p);
    expect(decodePlace("Casablanca")).toBeNull();
  });
});
